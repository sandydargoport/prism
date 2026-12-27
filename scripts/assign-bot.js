/**
 * The `/assign` bot: hands a starter issue to whoever asks for it, and frees it
 * again when nothing comes of it. Run by .github/workflows/assign.yml.
 *
 * It reads a comment only to compare it with two fixed commands. Nothing a
 * commenter writes is run, or repeated in a reply or a log.
 */
const OPEN_LABELS = ['good first issue', 'help wanted'];
/** An issue several people can take at once, such as one language each. */
const SHARED_LABEL = 'several welcome';
const REMIND_DAYS = 14;
const RELEASE_DAYS = 7;
const DAY = 86_400_000;
const REMINDER = '<!-- assign-reminder -->';
const BOT = 'github-actions[bot]';

const commandOf = (body) => {
  const text = (body ?? '').trim().toLowerCase();
  return text === '/assign' || text === '/unassign' ? text : null;
};
const labelsOf = (issue) => (issue.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name));
const isOpenToAssign = (issue) => labelsOf(issue).some((l) => OPEN_LABELS.includes(l));
const same = (a, b) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
const has = (people, login) => (people ?? []).some((p) => same(p.login, login));

/** A comment on an issue. */
async function onComment({ github, context }) {
  const { issue, comment } = context.payload;
  const command = commandOf(comment.body);
  if (!command || issue.pull_request || comment.user.type === 'Bot') return;

  const at = { ...context.repo, issue_number: issue.number };
  const say = (body) => github.rest.issues.createComment({ ...at, body });
  const login = comment.user.login;
  // The event is a snapshot; two people can ask within the same minute.
  const { data: now } = await github.rest.issues.get(at);
  const mine = has(now.assignees, login);

  if (command === '/unassign') {
    if (!mine) return say('This issue is not assigned to you, so nothing changed.');
    await github.rest.issues.removeAssignees({ ...at, assignees: [login] });
    return say('Unassigned, thanks for saying so. It is free for someone else now.');
  }

  if (now.state !== 'open') return say('This issue is closed, so there is nothing to assign.');
  if (mine) return say('This one is already yours.');
  if (!isOpenToAssign(now)) {
    await github.rest.issues.addLabels({ ...at, labels: ['needs-reply'] });
    return say('Thanks for offering! This issue is not marked as a starter issue, so the maintainer will answer here first.');
  }
  if (now.assignees.length > 0 && !labelsOf(now).includes(SHARED_LABEL)) {
    return say('Someone is already working on this one. The issues labelled `good first issue` with nobody assigned are free.');
  }
  const theirs = await github.paginate(github.rest.issues.listForRepo, { ...context.repo, state: 'open', assignee: login, per_page: 100 });
  const other = theirs.find((i) => !i.pull_request);
  if (other) {
    return say(`You already have #${other.number}. Finish that one first, or comment \`/unassign\` there, and then ask again here.`);
  }

  const { data: after } = await github.rest.issues.addAssignees({ ...at, assignees: [login] });
  // GitHub leaves out a person it cannot assign, and reports no error.
  if (!has(after.assignees, login)) {
    await github.rest.issues.addLabels({ ...at, labels: ['needs-reply'] });
    return say('GitHub did not let me assign this to you, so the maintainer will do it by hand.');
  }
  return say([
    'Assigned, thanks! Prism is a volunteer project so this work is unpaid. Mention this issue in your pull request so the two are linked.',
    '',
    `If plans change, comment \`/unassign\`. After ${REMIND_DAYS} days with no pull request, I will ask whether you are still on it.`,
  ].join('\n'));
}

/** Once a day: ask about a quiet starter issue, and free it a week later. */
async function sweep({ github, context, now = Date.now() }) {
  const issues = await github.paginate(github.rest.issues.listForRepo, { ...context.repo, state: 'open', assignee: '*', per_page: 100 });
  for (const issue of issues) {
    if (issue.pull_request || !isOpenToAssign(issue)) continue;
    const at = { ...context.repo, issue_number: issue.number };
    const events = await github.paginate(github.rest.issues.listEventsForTimeline, { ...at, per_page: 100 });
    for (const { login } of issue.assignees) {
      if (same(login, context.repo.owner)) continue;
      const pulls = events.filter((e) => e.event === 'cross-referenced' && e.source?.issue?.pull_request && same(e.source.issue.user?.login, login));
      if (pulls.some((e) => e.source.issue.state === 'open')) continue;

      // The clock starts again at anything the person did here.
      const times = [
        ...events.filter((e) => e.event === 'assigned' && same(e.assignee?.login, login)),
        ...events.filter((e) => e.event === 'commented' && same(e.user?.login, login)),
        ...pulls,
      ].map((e) => Date.parse(e.created_at)).filter(Number.isFinite);
      if (times.length === 0) continue;
      const last = Math.max(...times);
      const reminder = events.find((e) => e.event === 'commented' && e.user?.login === BOT
        && e.body?.includes(REMINDER) && e.body.includes(`@${login} `) && Date.parse(e.created_at) > last);

      if (reminder) {
        if (now - Date.parse(reminder.created_at) < RELEASE_DAYS * DAY) continue;
        await github.rest.issues.removeAssignees({ ...at, assignees: [login] });
        await github.rest.issues.createComment({ ...at, body: 'I have unassigned this so someone else can take it. If you are still on it, comment `/assign` to take it back.' });
      } else if (now - last >= REMIND_DAYS * DAY) {
        await github.rest.issues.createComment({ ...at, body: `${REMINDER}\n@${login} are you still working on this? Any reply keeps it yours. Without one, I will free it for someone else in ${RELEASE_DAYS} days.` });
      }
    }
  }
}

module.exports = { onComment, sweep, commandOf };
