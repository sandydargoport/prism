import { H2, P, Li, Ul, Go } from './prims';

export function TasksHelp() {
  return (
    <>
      <P>Create and manage to-do items with optional assignment, due dates, priorities, and categories.</P>
      <Ul>
        <Li><strong>Add</strong> via the &quot;Add Task&quot; button or inline text input</Li>
        <Li><strong>Complete</strong> by tapping anywhere on a task. If tasks get completed by accident, turn off <strong>Tap a task to complete it</strong> in <Go>Settings &gt; Input</Go>. Each task then has a checkbox that completes it, and a tap anywhere else opens the task</Li>
        <Li><strong>Edit</strong> with the gear icon on a task</Li>
        <Li><strong>Repeat</strong>: in a task&apos;s window, choose Daily, Weekly, Monthly, Yearly or <strong>Custom…</strong> (every so many days, weeks or months). Ticking a repeating task adds the next one, due on its next date, and unticking takes it back</Li>
        <Li><strong>Delete</strong> with the trash icon on a task, or from its edit window (parents only)</Li>
        <Li><strong>Filter</strong> by person, priority, or list</Li>
        <Li><strong>Group by Person</strong> to see tasks organized by family member</Li>
        <Li><strong>Sync</strong> with Microsoft To Do or Google Tasks (configure per-list in <Go>Settings &gt; Integrations</Go>)</Li>
        <Li><strong>Subtasks</strong>: Google Tasks subtasks and Microsoft To Do steps come in indented under their task, and ticking one in either place ticks it in the other</Li>
      </Ul>
      <H2>On the dashboard</H2>
      <P>
        The Tasks widget shows overdue tasks first, then the rest by priority (high,
        medium, low) and then by due date, with undated tasks last. If more tasks are
        open than fit, the footer counts the rest, so an overdue task is never among them
        while there is room for it.
      </P>
      <H2>Removed tasks are held for review</H2>
      <P>
        If a task disappears from the app you sync with, Prism keeps it and shows a
        <strong> Review</strong> button on the Tasks page. A parent chooses to delete it
        or keep it as a local task. If a lot vanish at once, which looks like a connection
        problem rather than someone tidying up, nothing is flagged and the sync says why,
        so a bad connection cannot quietly empty your list.
      </P>
      <P>
        Deleting a task in Prism also removes it from the app it syncs with. Your view
        settings (grouping, sorting and show-completed) are remembered between visits.
      </P>
    </>
  );
}
