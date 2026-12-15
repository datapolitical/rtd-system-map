import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

// Issue #229: the front door a contributor meets first. These tests pin the
// in-repo parts of phases 1, 3, 4 and 5 so the welcome cannot quietly rot:
// the CONTRIBUTING path, the templates, the contributor/agent separation,
// the DESIGN.md contents and summaries, the architecture and qa/ guides,
// the classic: script prefix, and the prepared starter-issue pack. They do
// not pin GitHub-side state (labels, Community Standards), which only the
// maintainer can change; qa/229-contributor-docs/REPORT.md tracks that.

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const exists = p => existsSync(new URL(`../${p}`, import.meta.url));

const ghAnchor = h =>
  h.trim().toLowerCase().replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\w\s-]/g, '').replace(/ /g, '-');

function anchorsOf(p) {
  const out = new Set();
  for (const line of read(p).split('\n')) {
    const m = line.match(/^#{1,6}\s+(.*)/);
    if (m) out.add(ghAnchor(m[1]));
  }
  return out;
}

test('phase 1: the front door files and templates exist', () => {
  for (const p of [
    'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md',
    '.github/PULL_REQUEST_TEMPLATE.md',
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/data_question.yml',
    '.github/ISSUE_TEMPLATE/config.yml',
  ]) assert.ok(exists(p), `${p} is missing`);
});

test('phase 1: templates ask for what a maintainer needs', () => {
  const bug = read('.github/ISSUE_TEMPLATE/bug_report.yml');
  for (const label of ['Place', 'Zoom or sheet', 'Theme', 'Device and browser', 'Screenshot']) {
    assert.ok(bug.includes(`label: ${label}`), `bug report is missing "${label}"`);
  }
  const data = read('.github/ISSUE_TEMPLATE/data_question.yml');
  assert.match(data, /label: Route or stop/);
  assert.match(data, /What RTD's own sources say/);
  assert.match(read('.github/ISSUE_TEMPLATE/config.yml'), /name: Open the map/);
  const pr = read('.github/PULL_REQUEST_TEMPLATE.md');
  for (const needle of ['What changed', 'What it changes for riders', 'What you ran', 'Before and after']) {
    assert.ok(pr.includes(needle), `PR template is missing "${needle}"`);
  }
});

test('phase 1: CONTRIBUTING gives the first-change path and the deploy rule', () => {
  const doc = read('CONTRIBUTING.md');
  for (const cmd of ['npm install', 'npm test', 'npm run build:data', 'npm run dev', 'npm run check']) {
    assert.ok(doc.includes(cmd), `CONTRIBUTING.md never says \`${cmd}\``);
  }
  assert.match(doc, /never deploy/);
  assert.match(doc, /search it for the part you're changing|search.*DESIGN\.md|Don't read it first/);
  assert.match(read('README.md'), /\[CONTRIBUTING\.md\]\(CONTRIBUTING\.md\)/);
});

test('phase 5: the Node version the docs name is pinned for a fresh clone', () => {
  // README.md and CONTRIBUTING.md both say "You need Node 22", but nothing in
  // a fresh clone said so until a command failed cryptically on another major.
  assert.ok(exists('.nvmrc'),
    '.nvmrc is missing: a newcomer on the wrong Node gets no hint');
  assert.match(read('.nvmrc'), /^22\b/m, '.nvmrc does not pin Node 22');
  const pkg = JSON.parse(read('package.json'));
  assert.match(String(pkg.engines?.node ?? ''), /22/,
    'package.json engines does not name Node 22, so npm never warns');
});

test('phase 3: shared rules are marked as shared, agent setup as the maintainer\'s', () => {
  for (const p of ['CLAUDE.md', 'DESIGN.md']) {
    assert.match(read(p).slice(0, 2000), /outside contributor/i,
      `${p} does not tell an outside contributor what is not for them`);
  }
  const readme = read('README.md');
  assert.match(readme, /^### Automation \(maintainer setup\)$/m);
  assert.match(readme, /needs Chris/);
  for (const p of ['docs/refining.md', 'docs/verification.md', 'docs/evaluation.md']) {
    assert.match(read(p).slice(0, 1500), /outside contributor/i,
      `${p} does not lead with the contributor's path`);
  }
});

test('phase 4: DESIGN.md contents anchors resolve and sections carry a summary', () => {
  const doc = read('DESIGN.md');
  assert.match(doc, /^\*\*Contents\*\*$/m);
  const anchors = anchorsOf('DESIGN.md');
  const toc = doc.slice(doc.indexOf('**Contents**'), doc.indexOf('\n## Principles'));
  for (const [, frag] of toc.matchAll(/\]\((#[^)]+)\)/g)) {
    assert.ok(anchors.has(frag.slice(1)), `DESIGN.md contents link ${frag} has no heading`);
  }
  for (const section of doc.split(/\n(?=## )/).slice(1)) {
    const title = section.split('\n')[0];
    const first = section.split('\n').slice(1).find(l => l.trim());
    assert.ok(
      first.startsWith('**In short:**') || /^Moved /.test(first),
      `"${title}" opens without a summary or a moved-pointer`,
    );
  }
});

test('phase 5: architecture, qa/ guide and the classic: prefix are in place', () => {
  const arch = read('docs/architecture.md');
  for (const needle of ['scripts/build-data.mjs', 'scripts/lib/sheets.mjs', 'scripts/tiles.mjs', 'live/']) {
    assert.ok(arch.includes(needle), `docs/architecture.md never mentions ${needle}`);
  }
  const qa = read('qa/README.md');
  assert.match(qa, /classic\//);
  assert.match(qa, /checks\//);
  const readme = read('README.md');
  assert.match(readme, /docs\/architecture\.md/);
  assert.match(readme, /qa\/README\.md/);
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.scripts.check, 'package.json lost the everyday `check` script');
  for (const name of Object.keys(pkg.scripts)) {
    if (/classic/i.test(name)) {
      assert.ok(name.startsWith('classic:'), `Classic script "${name}" lacks the classic: prefix`);
    }
  }
});

test('phase 5: the starter-issue pack is prepared for the maintainer to label', () => {
  const p = 'qa/229-contributor-docs/REPORT.md';
  assert.ok(exists(p), `${p} is missing: no prepared good-first-issue candidates`);
  const doc = read(p);
  assert.match(doc, /#578/, 'the pack no longer names its ready good-first candidate');
  assert.match(doc, /good first issue/);
});

test('stale wording: decisions are one file per change, not a line', () => {
  for (const p of ['README.md', 'DESIGN.md']) {
    const doc = read(p).replace(/\s+/g, ' ');
    assert.doesNotMatch(doc, /add a line to(\n| the decision log in \[?)docs\/decisions/,
      `${p} still says to add a line to docs/decisions/`);
    assert.match(doc, /add a file in \[docs\/decisions\/\]\([^)]+\) \(one per change\)/,
      `${p} does not say to add a file in docs/decisions/ (one per change)`);
  }
});

test('contributor-facing docs link only to files and anchors that exist', () => {
  const docs = [
    'README.md', 'CONTRIBUTING.md', 'CLAUDE.md', 'SECURITY.md',
    'docs/architecture.md', 'docs/development.md', 'docs/refining.md',
    'docs/verification.md', 'docs/evaluation.md', 'qa/README.md',
  ];
  for (const p of docs) {
    const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
    for (const [, url] of read(p).matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      if (/^(https?:|mailto:)/.test(url)) continue;
      const [path, frag] = url.split('#');
      const target = path ? (dir ? `${dir}/${path}` : path) : p;
      assert.ok(exists(target), `${p} links to missing ${url}`);
      if (frag && target.endsWith('.md')) {
        assert.ok(anchorsOf(target).has(frag), `${p} links to missing anchor ${url}`);
      }
    }
  }
});
