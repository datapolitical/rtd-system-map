// Uploads the map built on this machine to Cloudflare Pages (docs/upkeep.md).
// Nothing is built by Cloudflare: public/data is made here
// by `npm run build:data` / `npm run build:sheets` and is not in git.
//
//   npm run deploy                  from a branch: a preview at <branch>.rtd-system-map.pages.dev
//   npm run deploy                  from main: the live site
//   npm run deploy -- --allow-dirty deploy with uncommitted changes (marked dirty in the manifest)
//   npm run deploy -- --dry-run     do the checks and write the manifest, upload nothing
//
// It refuses to upload when the publish check fails (scripts/publish-check.mjs:
// the built data does not match the code beside it), when the worktree has
// uncommitted changes and --allow-dirty was not given, when HEAD is not the
// commit GitHub has for the branch (push first, or pull if behind; with
// --dry-run this is reported but is not an error), or, from main, when public/
// holds ignored files outside the built site (see judgePublicExtras; on a
// branch they are listed and uploaded, for previews of trials). It writes
// public/deploy-manifest.json (commit, branch, dirty, build time) so the
// deployed site says which commit it came from, then runs
// `wrangler pages deploy`. Credentials come from the environment:
// CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID (docs/upkeep.md).
//
// After a successful deploy from main it also refreshes the canonical build on
// this machine, /srv/projects/rtd-system-map/public (override with
// RTD_CANONICAL_PUBLIC; "none" turns it off): data/, tiles/ and
// vendor/ are replaced with what was just deployed, so the one copy other
// work builds from is never older than the live site. It keeps no backups;
// rolling back means Cloudflare's previous deployments.
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT = 'rtd-system-map';

// The ignored paths under public/ that a build makes and the site is meant to
// carry: files directly in public/data/, files directly in each folder the
// build makes there (BUILT_DATA_FOLDERS; nothing deeper),
// public/tiles/, public/vendor/ and public/deploy-manifest.json. Paths are as
// `git ls-files --others --ignored --exclude-standard --directory public/`
// prints them (a folder ends in /), with public/data/ and the build's folders
// in it already expanded to their entries (ignoredUnderPublic). Anything else
// is an extra: a trial's data, a scratch folder. That includes public/poster/:
// no loading pictures are written any more (scripts/poster-build.mjs), so a
// folder there is a leftover from an old build, never part of the built site.
// From main extras refuse the deploy; on a branch they are uploaded (a preview
// of a trial needs them) and listed.
//
// The folders build:data writes in public/data/: the departures tables
// (scripts/build-data.mjs; the publish check requires departures/index.json).
// The build records no list of its files, so a new folder is added here by
// hand, with the change that makes the build write it.
export const BUILT_DATA_FOLDERS = ['departures'];

// Tracked files `npm run build:data` / `npm run build:sheets` rewrite on every
// build: the opening view, loading sketch and programs stamp (public/index.html),
// the sharing image, icons and manifest, the printable card and slide, and the
// relay's tile grid. A clean checkout that has just been built is still clean,
// so deploy.mjs ignores plain worktree edits (" M") to these paths when it
// computes the manifest's dirty stamp (#1045). Anything staged, deleted,
// renamed, untracked, or any other edited path still counts as dirty.
export const BUILD_GENERATED = [
  'live/src/tiles.json',
  'public/icons/apple-touch-icon.png',
  'public/icons/favicon-32.png',
  'public/icons/icon-192.png',
  'public/icons/icon-512.png',
  'public/icons/icon-maskable-512.png',
  'public/index.html',
  'public/manifest.webmanifest',
  'public/og.png',
  'public/share/card-sheet.pdf',
  'public/share/card.pdf',
  'public/share/map-card-light.png',
  'public/share/map-slide-dark.png',
  'public/share/slide.pdf',
];

// `git status --porcelain` lines for changes that make the worktree dirty,
// leaving out only plain worktree modifications to BUILD_GENERATED.
export function uncommittedChanges(root = ROOT) {
  return execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .filter((line) => !(line.slice(0, 2) === ' M' && BUILD_GENERATED.includes(line.slice(3))));
}
export function judgePublicExtras(ignored, branch) {
  const expected = (p) =>
    /^public\/data\/[^/]+$/.test(p) ||
    BUILT_DATA_FOLDERS.some((dir) => p.startsWith(`public/data/${dir}/`) && /^[^/]+$/.test(p.slice(`public/data/${dir}/`.length))) ||
    p === 'public/data/' ||
    p === 'public/deploy-manifest.json' ||
    ['public/tiles/', 'public/vendor/'].some((dir) => p.startsWith(dir));
  const extras = ignored.filter((p) => !expected(p));
  return { extras, refuse: branch === 'main' && extras.length > 0 };
}

// Folders copied to the canonical build after a production deploy.
export const CANONICAL_FOLDERS = ['data', 'tiles', 'vendor'];
export const DEFAULT_CANONICAL_PUBLIC = '/srv/projects/rtd-system-map/public';

// Replace each CANONICAL_FOLDERS folder in `dest` with the one in `src`. Each
// is copied beside its target first and renamed over it, so a failed copy
// leaves the old folder. Returns the folders copied. Does nothing when `dest`
// does not exist or is the same folder as `src`.
export async function refreshCanonical(src, dest) {
  let s, d;
  try {
    [s, d] = await Promise.all([stat(src), stat(dest)]);
  } catch {
    return [];
  }
  if (s.ino === d.ino && s.dev === d.dev) return [];
  const done = [];
  for (const name of CANONICAL_FOLDERS) {
    const from = path.join(src, name);
    try {
      await stat(from);
    } catch {
      continue;
    }
    const next = path.join(dest, `.${name}.new`);
    await rm(next, { recursive: true, force: true });
    await cp(from, next, { recursive: true });
    await rm(path.join(dest, name), { recursive: true, force: true });
    await rename(next, path.join(dest, name));
    done.push(name);
  }
  return done;
}

function fail(message) {
  console.error(`Not deploying: ${message}`);
  process.exit(1);
}
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();

export async function ignoredUnderPublic(root = ROOT) {
  const listed = execFileSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', 'public/'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  const entries = async (p) => (await readdir(path.join(root, p), { withFileTypes: true })).map((e) => `${p}${e.name}${e.isDirectory() ? '/' : ''}`);
  const out = [];
  for (const p of listed) {
    if (p !== 'public/data/') {
      out.push(p);
      continue;
    }
    // public/data/ is ignored whole: look inside for subfolders, and inside the
    // folders the build makes for anything that is not a file.
    for (const e of await entries(p)) {
      if (BUILT_DATA_FOLDERS.some((dir) => e === `public/data/${dir}/`)) out.push(...(await entries(e)));
      else out.push(e);
    }
  }
  return out;
}

// Does HEAD match what GitHub has? Locally it must be exactly origin/<branch>.
// In GitHub Actions the build takes 8-15 minutes and main moves meanwhile, so
// a HEAD that is an ancestor of origin/<branch> is accepted: the run deploys
// the commit it was dispatched for, and a later step checks the live site
// serves that commit. `isAncestor(sha, remote)` is injected for testing.
export function judgeHeadAgainstRemote({ sha, remote, branch, inActions = false, isAncestor = () => false }) {
  if (remote === sha) return { ok: true };
  if (!remote) return { ok: false, why: `origin has no branch ${branch}; push it first` };
  if (inActions && isAncestor(sha, remote)) return { ok: true };
  return { ok: false, why: `HEAD ${sha.slice(0, 10)} is not origin/${branch} ${remote.slice(0, 10)}; push first, or pull if behind` };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const allowDirty = args.has('--allow-dirty');
  const dryRun = args.has('--dry-run');
  const unknown = [...args].filter((a) => !['--allow-dirty', '--dry-run'].includes(a));
  if (unknown.length) fail(`unknown option ${unknown.join(' ')}; options are --allow-dirty and --dry-run`);

  // 1. The built site must be whole and current.
  const check = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'publish-check.mjs')], { cwd: ROOT, stdio: 'inherit' });
  if (check.status !== 0) fail('the publish check failed (above); build with npm run build:data or npm run build:sheets');

  // 2. Which commit this is, and that GitHub has it.
  const sha = git('rev-parse', 'HEAD');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branch === 'HEAD') fail('the checkout is on no branch (detached HEAD); check out a branch');
  const changes = uncommittedChanges();
  const dirty = changes.length > 0;
  if (dirty && !allowDirty) {
    fail(`the worktree has uncommitted changes; commit them, or pass --allow-dirty:\n  ${changes.map((line) => line.slice(3)).join('\n  ')}`);
  }

  let remote = null;
  try {
    git('fetch', 'origin', branch);
    remote = git('rev-parse', `refs/remotes/origin/${branch}`);
  } catch {
    // no such branch on GitHub
  }
  const verdict = judgeHeadAgainstRemote({
    sha,
    remote,
    branch,
    inActions: process.env.GITHUB_ACTIONS === 'true',
    isAncestor: (a, b) => {
      try {
        execFileSync('git', ['merge-base', '--is-ancestor', a, b], { cwd: ROOT, stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    },
  });
  if (!verdict.ok) {
    if (dryRun) console.warn(`Would not deploy: ${verdict.why} (dry run, carrying on)`);
    else fail(verdict.why);
  }

  // 3. Nothing stray goes to the live site.
  const { extras, refuse } = judgePublicExtras(await ignoredUnderPublic(), branch);
  if (refuse) fail(`public/ holds files that are not part of the built site; remove them, or deploy from a branch:\n  ${extras.join('\n  ')}`);
  if (extras.length) console.log(`also uploading (preview only): ${extras.join(', ')}`);

  const meta = JSON.parse(await readFile(path.join(ROOT, 'public', 'data', 'meta.json'), 'utf8'));
  const manifest = { commit: sha, branch, dirty, built: meta.built, deployed: new Date().toISOString() };
  await writeFile(path.join(ROOT, 'public', 'deploy-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Manifest: ${sha.slice(0, 10)} on ${branch}${dirty ? ' (dirty)' : ''}, data built ${meta.built}`);

  if (dryRun) {
    console.log('Dry run: nothing uploaded.');
    process.exit(0);
  }

  // 4. Upload.
  for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
    if (!process.env[name]) fail(`${name} is not set in the environment (docs/upkeep.md says where it comes from)`);
  }
  const wrangler = path.join(ROOT, 'node_modules', '.bin', 'wrangler');
  const subject = git('log', '-1', '--format=%s');
  const up = spawnSync(
    wrangler,
    ['pages', 'deploy', 'public', '--project-name', PROJECT, '--branch', branch, '--commit-hash', sha, '--commit-message', subject, ...(dirty ? ['--commit-dirty=true'] : [])],
    { cwd: ROOT, stdio: 'inherit' },
  );
  if (up.status === 0 && branch === 'main') {
    const dest = process.env.RTD_CANONICAL_PUBLIC ?? DEFAULT_CANONICAL_PUBLIC;
    if (dest !== 'none') {
      try {
        const done = await refreshCanonical(path.join(ROOT, 'public'), dest);
        console.log(done.length ? `Refreshed ${dest}: ${done.join(', ')}` : `Canonical build not refreshed (${dest} missing or this checkout)`);
      } catch (e) {
        console.error(`Deployed, but refreshing ${dest} failed: ${e.message}`);
        process.exit(1);
      }
    }
  }
  process.exit(up.status ?? 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
