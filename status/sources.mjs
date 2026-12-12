// Live sources for the status page (see CLAUDE.md "Status page"). Every
// collector is read-only, cached by the caller (~45s), and returns
// {data, error} so a section that could not be read says so on the page
// instead of rendering empty. Pure parsers are exported for tests; they
// take already-fetched shapes and never see real secrets: usage numbers are
// fetched at runtime and are never stored in this repo.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';

// Root-relative by default (CLAUDE.md: never commit a real tailnet address);
// ASK_BASE_URL in the service environment can make it absolute.
export const ASK_URL = process.env.ASK_BASE_URL ? process.env.ASK_BASE_URL.replace(/\/?$/, '') + '/ask.html?q=' : '/ask.html?q=';
const safe = (f, d) => { try { return f(); } catch { return d; } };

// --- ask-tool questions -------------------------------------------------
// Shown only if project == "rtd-system-map" (top-level in questions.json),
// not closed, and unanswered = a question id in questions.json with no
// answers.jsonl entry whose qid matches. Input: [{name, dir, mtime, project,
// closed}] plus file readers injected so tests use fixtures.
//
// The page answers in place, so each item carries what it needs: the choices,
// the pictures (detail.images [{src,label}] or detail.image), one line of
// recommendation, a priority (question.priority, 1 = most urgent, default 5)
// and the day it was raised (batch.raised, else the file's mtime).
// Answers go to ASK_DATA + NAME + '/answer', the ask server's own endpoint.
export const ASK_DATA = process.env.ASK_DATA_BASE ? process.env.ASK_DATA_BASE.replace(/\/?$/, '/') : '/ask-data/q/';
export const STALE_DAYS = 3; // older than this (>= 3 days) is hidden
const IMG = /^\/(?!\/)[^\s?#]*\.(png|jpe?g|webp|gif|svg)$/i;
const oneLine = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);

export function pictures(q) {
  const d = q.detail || {};
  const list = Array.isArray(d.images) ? d.images : d.image ? [{ src: d.image, label: d.image_label || '' }] : [];
  return list.filter((i) => i && IMG.test(String(i.src || ''))).slice(0, 6)
    .map((i) => ({ src: i.src, full: IMG.test(String(i.full || '')) ? i.full : i.src, label: oneLine(i.label, 60) }));
}

export function recommendation(q) {
  const d = q.detail || {};
  const rec = (q.choices || []).find((c) => /\(recommended\)/i.test(c.label || '') || c.key === d.recommend);
  const text = oneLine(d.recommendation, 160) || (rec ? 'Recommended: ' + oneLine(String(rec.label).replace(/\s*\(recommended\)/i, ''), 120) : '');
  return { key: rec?.key || null, text };
}

export function parseQuestions(batches) {
  const out = [];
  for (const b of batches) {
    if (b.project !== 'rtd-system-map' || b.closed) continue;
    const qs = b.questions || [];
    const answered = new Set(b.answers || []);
    for (const q of qs) {
      if (!q.id || answered.has(q.id)) continue;
      const rec = recommendation(q);
      out.push({
        name: b.name, id: q.id, prompt: oneLine(q.prompt, 160),
        at: Number.isFinite(Date.parse(b.raised)) ? b.raised : b.mtime || null,
        priority: Number.isFinite(+q.priority) ? +q.priority : 5,
        choices: (q.choices || []).filter((c) => c.key && c.label)
          .map((c) => ({ key: String(c.key), label: oneLine(c.label, 80), note: !!c.opens_note })),
        images: pictures(q), why: oneLine((q.detail || {}).chose, 900), rec: rec.text, recKey: rec.key,
        needsExtra: !!((q.fields && q.fields.length) || q.photos),
        url: ASK_URL + encodeURIComponent(b.name),
        answerUrl: ASK_DATA + encodeURIComponent(b.name) + '/answer',
      });
    }
  }
  return out.sort((a, c) => new Date(c.at || 0) - new Date(a.at || 0));
}

// The bar for the top of the page (Chris, 12-11): an item is shown only when it
// can be settled in a few seconds from the page itself: a picture, a
// recommendation, at least two choices, nothing that needs a photo or a form
// field, and raised within STALE_DAYS. Everything else is counted, never shown.
// Most urgent first; at equal priority, the one waiting longest.
export function triageQuestions(items, now = Date.now()) {
  const ready = [], stale = [], notReady = [];
  for (const i of items) {
    const t = Date.parse(i.at || '');
    if (!Number.isFinite(t) || now - t >= STALE_DAYS * 86400e3) { stale.push(i); continue; }
    if (!i.images.length || !i.rec || i.choices.length < 2 || i.needsExtra) { notReady.push(i); continue; }
    ready.push(i);
  }
  ready.sort((a, c) => a.priority - c.priority || Date.parse(a.at) - Date.parse(c.at));
  return { ready, stale, notReady };
}

export function readQuestions(root, maxAgeDays = 30, now = Date.now()) {
  return safe(() => {
    const batches = [];
    for (const name of fs.readdirSync(root)) {
      const dir = path.join(root, name);
      const qp = path.join(dir, 'questions.json');
      const st = safe(() => fs.statSync(qp));
      if (!st?.isFile() || now - st.mtimeMs > maxAgeDays * 86400e3) continue;
      const q = safe(() => JSON.parse(fs.readFileSync(qp, 'utf8')), null);
      if (!q?.questions?.length) continue;
      const answers = safe(() => fs.readFileSync(path.join(dir, 'answers.jsonl'), 'utf8')
        .split('\n').filter(Boolean).map((l) => safe(() => JSON.parse(l).qid)).filter(Boolean), []);
      batches.push({ name, mtime: st.mtime.toISOString(), raised: q.raised, questions: q.questions, answers, project: q.project, closed: q.closed });
    }
    return { data: triageQuestions(parseQuestions(batches), now), error: '' };
  }, { data: null, error: `can't read ${root}` });
}

// --- CodexBar usage snapshot ---------------------------------------------
// Keep only provider name + windows (label, used%, reset). Email, cost and
// credits are dropped here so they can never reach the page or a fixture.
export function parseUsage(snapshot) {
  if (!snapshot?.providers?.length) throw new Error('no providers in snapshot');
  return {
    generatedAt: snapshot.generatedAt || null,
    providers: snapshot.providers.filter((p) => p.enabled !== false).map((p) => ({
      name: p.name || p.id,
      windows: (p.windows || []).map((w) => ({
        label: w.label || w.kind || '', used: Number.isFinite(+w.usedPercent) ? +w.usedPercent : null,
        resetAt: w.resetAt || null,
      })).filter((w) => w.used !== null),
    })).filter((p) => p.windows.length),
  };
}

export async function fetchUsage(url, host, timeoutMs = 8000) {
  const r = await fetch(url, { headers: host ? { Host: host } : {}, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return parseUsage(await r.json());
}

// --- pull requests ---------------------------------------------------------
const prNumbers = (s) => [...String(s || '').matchAll(/#(\d+)/g)].map((m) => +m[1]);

export function parseReview(comments = []) {
  const body = [...comments].reverse()
    .find((c) => String(c.body || c || '').includes('## Independent review'));
  if (!body) return { reviewed: false, serious: null, minor: null, at: null };
  const text = String(body.body || body);
  const near = (word) => {
    if (new RegExp(`\\b(no|zero|0)\\s+(?:\\w+\\s+){0,2}${word}\\b`, 'i').test(text)) return 0;
    // Anchored counts only: "2 serious, 3 minor.", "3 minor findings",
    // "minor: 2". A bare "580 minor wording" (a line number near the word)
    // must never become a count.
    const m = text.match(new RegExp(`(\\d+)\\s+${word}\\s+(?:findings?|issues?|problems?)\\b`, 'i'))
      || text.match(new RegExp(`(\\d+)\\s+${word}\\s*[,.;:]`, 'i'))
      || text.match(new RegExp(`${word}\\s*(?:findings?|issues?)?\\s*[:=]\\s*(\\d+)`, 'i'));
    return m ? +m[1] : null;
  };
  return { reviewed: true, serious: near('serious'), minor: near('minor'), at: body.createdAt || null };
}

function ciState(rollup = [], pr = null) {
  const agg = pr?.commits?.nodes?.at(-1)?.commit?.statusCheckRollup?.state;
  if (agg) return /SUCCESS|NEUTRAL/.test(agg) ? 'passing' : /FAIL|ERROR/.test(agg) ? 'failing' : 'pending';
  const states = rollup.map((c) => c.conclusion || c.state || '').filter(Boolean);
  if (!states.length) return 'none';
  if (states.some((s) => /FAIL|ERROR|CANCEL/i.test(s))) return 'failing';
  if (states.some((s) => /PENDING|QUEUED|IN_PROGRESS/i.test(s) && !/SUCCESS|NEUTRAL|SKIPPED/.test(s))) return 'pending';
  if (states.every((s) => /SUCCESS|NEUTRAL|SKIPPED/.test(s))) return 'passing';
  return 'pending';
}

export function parsePRs(open = [], merged = [], now = Date.now()) {
  const mapPR = (p, mergedFlag) => {
    const review = parseReview(p.comments?.nodes || p.comments || []);
    return {
      number: p.number, title: p.title || '', branch: p.headRefName || '',
      url: p.url || '', createdAt: p.createdAt || null, mergedAt: p.mergedAt || null,
      mergeCommit: p.mergeCommit?.oid || null,
      reviewDecision: p.reviewDecision || '',
      review, ci: ciState(p.statusCheckRollup || [], p),
      checks: (p.statusCheckRollup || []).map((c) => c.name).filter(Boolean),
      merged: mergedFlag,
    };
  };
  const openList = open.map((p) => mapPR(p, false)).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const recent = merged.filter((p) => p.mergedAt && now - new Date(p.mergedAt) <= 86400e3)
    .map((p) => mapPR(p, true)).sort((a, b) => new Date(b.mergedAt) - new Date(a.mergedAt));
  for (const p of recent) p.deployed = null;
  return { open: openList, recentMerged: recent, mergedAll: merged.map((p) => mapPR(p, true)) };
}

// PRs merged on main but not deployed: commits after the deployed commit
// whose subject names a PR, plus those PRs' merge commits not ancestors of
// the deployed commit (checked by the caller with git, passed in as a Set).
export function undeployed({ deployCommit, logs = [], mergedPRs = [], deployedOids = [] }) {
  const deployed = new Set(deployedOids);
  const bySubject = new Set();
  for (const line of logs) {
    const oid = line.split(' ')[0];
    if (deployed.has(oid)) continue;
    for (const n of prNumbers(line)) bySubject.add(n);
  }
  // A merged PR counts as undeployed only if its merge commit is itself in
  // the post-deploy range; older merged PRs (recently commented on) are not.
  const inRange = new Set(logs.map((l) => l.split(' ')[0]));
  const notDeployed = mergedPRs.filter((p) => p.mergeCommit && inRange.has(p.mergeCommit)).map((p) => p.number);
  return [...new Set([...bySubject, ...notDeployed])].sort((a, b) => a - b);
}

// --- workers (mini) ----------------------------------------------------------
export function parseWorkers(json, now = Date.now()) {
  const rows = json?.data || json || [];
  return rows.filter((s) => s && !s.isTerminated)
    .map((s) => ({
      id: s.id, name: s.displayName || s.id, role: s.role || '',
      status: s.status || '', activity: s.activity || '',
      branch: s.branch || '', prs: (s.prs || []).map((p) => (typeof p === 'string' ? p : p.number || p.url || '')).filter(Boolean),
      ci: s.ci || '', review: s.review || '',
      updatedAt: s.lastActivityAt || s.updatedAt || null,
      ageMin: s.updatedAt ? Math.max(0, Math.round((now - new Date(s.updatedAt)) / 6e4)) : null,
    }))
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
}

// --- Mac jobs ------------------------------------------------------------------
export function parseMacJobs(rows, now = Date.now()) {
  const job = (r) => ({
    id: r.id, title: r.title || '', state: r.state || '',
    started: r.started ? new Date(r.started * 1000).toISOString() : null,
    finished: r.finished ? new Date(r.finished * 1000).toISOString() : null,
    result: r.result ? String(r.result).split('\n')[0].slice(0, 160) : '',
    slot: r.port_slot ?? null, engine: r.engine || '',
  });
  const all = rows.map(job);
  const running = all.filter((j) => j.state === 'running');
  const queued = all.filter((j) => /queue|pending|waiting/i.test(j.state));
  const recentDone = all.filter((j) => ['done', 'failed', 'cancelled', 'error'].includes(j.state))
    .sort((a, b) => new Date(b.finished || b.started || 0) - new Date(a.finished || a.started || 0)).slice(0, 8);
  // A running job with a slot holds one of the 3 Mac slots; slotless running
  // jobs (shouldn't happen) still count so the page never understates load.
  return { running, queued, recentDone, slotsUsed: running.length, slotsTotal: 3, now };
}

// --- collectors (impure, bounded) ---------------------------------------------
const exec = (bin, args, opts = {}) => execFileSync(bin, args, {
  encoding: 'utf8', timeout: 15000, maxBuffer: 16e6, stdio: ['ignore', 'pipe', 'ignore'], ...opts,
});

export function collectWorkers(bin = process.env.AO_BIN || 'ao') {
  return safe(() => ({ data: parseWorkers(JSON.parse(exec(bin, ['session', 'ls', '--project', 'rtd-system-map', '--json']))), error: '' }),
    { data: null, error: 'workers: ao session ls failed' });
}

export function collectMacJobs(db = process.env.MAC_JOBS_DB || path.join(os.homedir(), '.local/state/mac-jobs/jobs.sqlite3')) {
  const py = 'import sqlite3,sys,json\n'
    + 'db=sqlite3.connect("file:"+sys.argv[1]+"?mode=ro",uri=True);db.row_factory=sqlite3.Row\n'
    + 'rows=[dict(r) for r in db.execute("select id,title,state,started,finished,result,port_slot,engine from jobs order by id desc limit 60")]\n'
    + 'print(json.dumps(rows))';
  return safe(() => ({ data: parseMacJobs(JSON.parse(exec('python3', ['-c', py, db]))), error: '' }),
    { data: null, error: 'Mac jobs: job database unreadable' });
}

export async function collectAll(cfg, ghQuery, now = Date.now()) {
  // cfg: {questionsDir, usageUrl, usageHost, manifestUrl, ghBin, aoBin, macDb, gitDirs}
  const errors = {};
  const questions = readQuestions(cfg.questionsDir);
  if (questions.error) errors.questions = questions.error;

  let usage = null;
  try { usage = await fetchUsage(cfg.usageUrl, cfg.usageHost); }
  catch (e) { errors.usage = `usage: ${e.message}`; }

  let manifest = null;
  try {
    const r = await fetch(cfg.manifestUrl, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const m = await r.json();
    manifest = { commit: m.commit || '', deployedAt: m.deployed || null, builtAt: m.built || null };
  } catch (e) { errors.live = `live site: ${e.message}`; }

  let prs = { open: [], recentMerged: [] };
  try {
    const raw = JSON.parse(exec(cfg.ghBin || 'gh', ['api', 'graphql', '-f', `query=${ghQuery}`]));
    const repo = raw.data?.repository || raw.data || {};
    prs = parsePRs(repo.openPRs?.nodes || [], repo.mergedPRs?.nodes || [], now);
  } catch (e) { errors.pullRequests = 'pull requests: gh query failed'; }

  const workers = collectWorkers(cfg.aoBin);
  if (workers.error) errors.workers = workers.error;
  const mac = collectMacJobs(cfg.macDb);
  if (mac.error) errors.macJobs = mac.error;

  // What's on main but not deployed: git log from the deployed commit to
  // origin/main in the first gitDir that knows both. Best-effort: a stale
  // pinned checkout still yields its last fetched origin/main.
  let undeployedPRs = null;
  if (manifest?.commit) {
    undeployedPRs = safe(() => {
      for (const dir of cfg.gitDirs || []) {
        const logs = safe(() => exec('git', ['-C', dir, 'log', '--format=%H %s', `${manifest.commit}..origin/main`]).split('\n').filter(Boolean), null);
        if (!logs) continue;
        return undeployed({ deployCommit: manifest.commit, logs, mergedPRs: prs.mergedAll || prs.recentMerged });
      }
      return null;
    }, null);
    if (undeployedPRs === null) errors.live = (errors.live || '') + ' (could not compare main with the deployed commit)';
    // One git dir only (the first that knows the deployed commit), and read
    // exit statuses: 0 = ancestor, 1 = not ancestor, anything else = unknown.
    const dir0 = (cfg.gitDirs || []).find((dir) =>
      spawnSync('git', ['-C', dir, 'cat-file', '-e', manifest.commit], { timeout: 10000 }).status === 0);
    for (const p of prs.recentMerged) {
      if (!p.mergeCommit || !dir0) { p.deployed = null; continue; }
      const st = spawnSync('git', ['-C', dir0, 'merge-base', '--is-ancestor', p.mergeCommit, manifest.commit], { timeout: 10000 }).status;
      p.deployed = st === 0 ? true : st === 1 ? false : null;
    }
  }

  return { questions: questions.data, usage, manifest, undeployedPRs, prs, workers: workers.data, macJobs: mac.data, errors, at: new Date(now).toISOString() };
}

const STEPS = `nodes {
    number title headRefName createdAt url reviewDecision mergedAt mergeCommit { oid }
    commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
    comments(last: 20) { nodes { body createdAt } } }`;
export const buildPRQuery = (owner, name) => `query {
  repository(owner: "${owner}", name: "${name}") {
  openPRs: pullRequests(first: 30, states: OPEN, orderBy: {field: CREATED_AT, direction: ASC}) { ${STEPS} }
  mergedPRs: pullRequests(first: 20, states: MERGED, orderBy: {field: UPDATED_AT, direction: DESC}) { ${STEPS.replace('reviewDecision ', '')} } } }`;
export const PR_QUERY = buildPRQuery('OWNER', 'NAME');
