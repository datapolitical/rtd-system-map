// An in-memory `gh` for the issue tests and for `issues.mjs --simulate-after`: it knows the five commands the nightly
// issue step uses (issue list / create / edit / comment / close) and keeps issues as plain objects.
export class FakeGh {
  constructor(issues = []) {
    this.issues = issues; this.next = 1 + issues.reduce((n, i) => Math.max(n, i.number), 0);
    this.calls = []; this.comments = [];
    this.gh = (args) => this.run(args);
  }
  run(args) {
    this.calls.push(args);
    const [kind, cmd, ...rest] = args;
    if (kind !== 'issue') throw new Error(`fake gh: ${args.join(' ')}`);
    const opt = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
    const num = () => +rest.find((x) => /^\d+$/.test(x));
    if (cmd === 'list') {
      const label = opt('--label'), state = opt('--state') ?? 'open';
      return JSON.stringify(this.issues.filter((i) => (!label || i.labels.some((l) => l.name === label)) && (state === 'all' || i.state.toLowerCase() === state)).map(({ number, title, body, state, labels }) => ({ number, title, body, state, labels })));
    }
    if (cmd === 'create') { const i = { number: this.next++, title: opt('--title'), body: opt('--body'), state: 'OPEN', labels: [{ name: opt('--label') }] }; this.issues.push(i); return `https://example.test/issues/${i.number}`; }
    const i = this.issues.find((x) => x.number === num());
    if (!i) throw new Error(`fake gh: no issue ${num()}`);
    if (cmd === 'edit') { if (opt('--body') != null) i.body = opt('--body'); return ''; }
    if (cmd === 'comment') { this.comments.push({ number: i.number, body: opt('--body') }); return ''; }
    if (cmd === 'close') { i.state = 'CLOSED'; if (opt('--comment')) this.comments.push({ number: i.number, body: opt('--comment') }); return ''; }
    throw new Error(`fake gh: ${args.join(' ')}`);
  }
  /** What a person does on the page. */
  personClose(number) { this.issues.find((i) => i.number === number).state = 'CLOSED'; }
  label(number, name) { this.issues.find((i) => i.number === number).labels.push({ name }); }
}
