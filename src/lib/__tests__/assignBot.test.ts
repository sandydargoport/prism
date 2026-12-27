/**
 * The /assign bot (scripts/assign-bot.js), against a stand-in for the
 * GitHub API: who gets an issue, who does not, and when a quiet one is freed.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const bot = require('../../../scripts/assign-bot.js') as {
  onComment: (a: unknown) => Promise<unknown>;
  sweep: (a: unknown) => Promise<void>;
};

type Person = { login: string };
type Issue = { number: number; state: string; labels: { name: string }[]; assignees: Person[]; pull_request?: object };

const issue = (over: Partial<Issue> = {}): Issue =>
  ({ number: 7, state: 'open', labels: [{ name: 'good first issue' }], assignees: [], ...over });

function setup({ target = issue(), held = [] as Issue[], events = [] as object[], refuse = false } = {}) {
  const said: string[] = [];
  const issues = {
    get: jest.fn(async () => ({ data: target })),
    createComment: jest.fn(async ({ body }: { body: string }) => { said.push(body); }),
    addLabels: jest.fn(async () => {}),
    addAssignees: jest.fn(async ({ assignees }: { assignees: string[] }) => ({
      data: { assignees: refuse ? target.assignees : [...target.assignees, ...assignees.map((login) => ({ login }))] },
    })),
    removeAssignees: jest.fn(async () => {}),
    listForRepo: 'issues',
    listEventsForTimeline: 'events',
  };
  const github = { rest: { issues }, paginate: async (what: string) => (what === 'issues' ? held : events) };
  const repo = { owner: 'keeper', repo: 'prism' };
  const comment = (body: string, login = 'robin') => bot.onComment({
    github,
    context: { repo, payload: { issue: target, comment: { body, user: { login, type: 'User' } } } },
  });
  return { issues, said, comment, sweep: (now: number) => bot.sweep({ github, context: { repo }, now }) };
}

describe('/assign', () => {
  it('gives a free starter issue to the person who asks', async () => {
    const t = setup();
    await t.comment(' /assign\n');
    expect(t.issues.addAssignees).toHaveBeenCalledWith(expect.objectContaining({ issue_number: 7, assignees: ['robin'] }));
    expect(t.said[0]).toMatch(/^Assigned, thanks!/);
    expect(t.said[0]).toMatch(/volunteer project so this work is unpaid/);
  });

  it('ignores a comment that only mentions the command, and pull requests', async () => {
    const t = setup();
    await t.comment('/assign me please');
    await t.comment('can I /assign this?');
    const pr = setup({ target: issue({ pull_request: {} }) });
    await pr.comment('/assign');
    for (const x of [t, pr]) {
      expect(x.issues.addAssignees).not.toHaveBeenCalled();
      expect(x.said).toEqual([]);
    }
  });

  it.each([
    ['taken', { target: issue({ assignees: [{ login: 'sam' }] }) }, /already working on this/],
    ['closed', { target: issue({ state: 'closed' }) }, /is closed/],
    ['already theirs', { target: issue({ assignees: [{ login: 'Robin' }] }) }, /already yours/],
    ['held by a person with another issue', { held: [issue({ number: 3 })] }, /already have #3/],
  ])('does not assign an issue that is %s', async (_name, state, reply) => {
    const t = setup(state);
    await t.comment('/assign');
    expect(t.issues.addAssignees).not.toHaveBeenCalled();
    expect(t.said).toEqual([expect.stringMatching(reply)]);
  });

  it('leaves an issue that is not a starter issue to the maintainer', async () => {
    const t = setup({ target: issue({ labels: [{ name: 'P1' }] }) });
    await t.comment('/assign');
    expect(t.issues.addAssignees).not.toHaveBeenCalled();
    expect(t.issues.addLabels).toHaveBeenCalledWith(expect.objectContaining({ labels: ['needs-reply'] }));
  });

  it('lets several people share an issue marked for it', async () => {
    const t = setup({ target: issue({ labels: [{ name: 'good first issue' }, { name: 'several welcome' }], assignees: [{ login: 'sam' }] }) });
    await t.comment('/assign');
    expect(t.issues.addAssignees).toHaveBeenCalled();
  });

  it('says so when GitHub quietly refuses the person', async () => {
    const t = setup({ refuse: true });
    await t.comment('/assign');
    expect(t.said[0]).toMatch(/did not let me assign/);
    expect(t.issues.addLabels).toHaveBeenCalled();
  });
});

describe('/unassign', () => {
  it('frees your own issue, and nobody else\'s', async () => {
    const mine = setup({ target: issue({ assignees: [{ login: 'robin' }] }) });
    await mine.comment('/unassign');
    expect(mine.issues.removeAssignees).toHaveBeenCalledWith(expect.objectContaining({ assignees: ['robin'] }));

    const theirs = setup({ target: issue({ assignees: [{ login: 'sam' }] }) });
    await theirs.comment('/unassign');
    expect(theirs.issues.removeAssignees).not.toHaveBeenCalled();
  });
});

describe('the daily check', () => {
  const day = (n: number) => new Date(Date.UTC(2030, 0, 1 + n)).toISOString();
  const at = (n: number) => Date.parse(day(n));
  const assigned = { event: 'assigned', assignee: { login: 'robin' }, created_at: day(0) };
  const reminded = { event: 'commented', user: { login: 'github-actions[bot]' }, body: '<!-- assign-reminder -->\n@robin are you still working on this?', created_at: day(14) };
  const held = [issue({ assignees: [{ login: 'robin' }] })];
  const pull = (state: string) => ({ event: 'cross-referenced', created_at: day(2), source: { issue: { state, pull_request: {}, user: { login: 'robin' } } } });

  it('asks once after 14 days, not before', async () => {
    const t = setup({ held, events: [assigned] });
    await t.sweep(at(13));
    expect(t.said).toEqual([]);
    await t.sweep(at(14));
    expect(t.said).toEqual([expect.stringContaining('@robin are you still working on this?')]);
    const asked = setup({ held, events: [assigned, reminded] });
    await asked.sweep(at(20));
    expect(asked.said).toEqual([]);
  });

  it('frees the issue 7 days after asking', async () => {
    const t = setup({ held, events: [assigned, reminded] });
    await t.sweep(at(21));
    expect(t.issues.removeAssignees).toHaveBeenCalledWith(expect.objectContaining({ assignees: ['robin'] }));
  });

  it('starts the clock again when the person replies', async () => {
    const t = setup({ held, events: [assigned, reminded, { event: 'commented', user: { login: 'robin' }, body: 'yes', created_at: day(15) }] });
    await t.sweep(at(28));
    expect(t.issues.removeAssignees).not.toHaveBeenCalled();
    expect(t.said).toEqual([]);
  });

  it('leaves someone with an open pull request alone, but not a closed one', async () => {
    const open = setup({ held, events: [assigned, pull('open')] });
    await open.sweep(at(60));
    expect(open.said).toEqual([]);
    const closed = setup({ held, events: [assigned, pull('closed')] });
    await closed.sweep(at(60));
    expect(closed.said).toHaveLength(1);
  });

  it('never touches the maintainer or an issue that is not a starter issue', async () => {
    const events = [{ ...assigned, assignee: { login: 'keeper' } }, assigned];
    const t = setup({ held: [issue({ assignees: [{ login: 'keeper' }] }), issue({ labels: [], assignees: [{ login: 'robin' }] })], events });
    await t.sweep(at(90));
    expect(t.said).toEqual([]);
    expect(t.issues.removeAssignees).not.toHaveBeenCalled();
  });
});

describe('the workflow', () => {
  const yml = readFileSync(join(__dirname, '../../../.github/workflows/assign.yml'), 'utf8');

  it('can change issues and nothing else, and never pastes the comment into a script', () => {
    expect(/^permissions:\n((?: {2}.*\n)+)/m.exec(yml)![1]!.trim().split(/\n\s*/).sort()).toEqual(['contents: read', 'issues: write']);
    for (const script of yml.match(/script: .*$/gm)!) expect(script).not.toContain('${{');
    expect(yml).not.toMatch(/secrets\.|pull_request_target/);
  });
});
