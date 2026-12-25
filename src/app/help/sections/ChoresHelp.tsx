import { H2, P, Li, Ul, Go } from './prims';

export function ChoresHelp() {
  return (
    <>
      <P>Family chores with an approval workflow and point system.</P>
      <H2>What to Do</H2>
      <P>The Chores page opens on what to do: <strong>Due today</strong> (late ones and those with no due date included), <strong>Tomorrow</strong> and <strong>Later this week</strong>, each with the person&apos;s dot. Tap a chore to tick it; it leaves the list, and the toast has <strong>Undo</strong>. A chore waiting for a parent shows on one line with <strong>Approve</strong>.</P>
      <P>When someone ticks the last of their own chores due today, a plane flies across the page with their name. It does not wait for anyone else&apos;s chores.</P>
      <H2>Postpone or Skip</H2>
      <P>The <strong>&hellip;</strong> at the end of a chore&apos;s row has <strong>Postpone a day</strong> and <strong>Postpone a week</strong>: the chore moves to that day and says <strong>Postponed</strong>. It keeps its usual repeat, so the round after it is due on its normal day. <strong>Skip this round</strong> asks for a parent&apos;s PIN and lets this round go: no points, and the next round comes on its normal day. History lists each postpone and skip with who did it.</P>
      <P>In the Chores widget on a dashboard, a chore ticked today moves to the end as one slim, quieter line, so the open ones stand out. When every chore is done, the widget says <strong>All done today</strong>. To take a tick back, use the Chores page, which keeps full rows.</P>
      <P>Setting chores up is under <strong>Manage</strong>: every chore with its switch, points and category, the filters, and Group by Person. <strong>Done</strong> goes back to the list.</P>
      <H2>How It Works</H2>
      <Ul>
        <Li>A parent creates a chore with a frequency and point value</Li>
        <Li>For a chore that is not daily, weekly or monthly, pick <strong>Custom</strong> and fill in <strong>Repeat every</strong> with the number of days, such as every 10 days</Li>
        <Li>A child marks it complete. It enters &quot;Pending Approval&quot;</Li>
        <Li>A parent approves. Points are awarded and the next due date advances</Li>
        <Li>If a parent completes it, it&apos;s auto-approved</Li>
      </Ul>
      <H2>Categories</H2>
      <P>A chore&apos;s category sets the emoji on its row and in the Category filter. Parents can change them under <Go>Chores &gt; the header menu &gt; Manage categories</Go>: tap an emoji to pick another, for the built-in categories too, add a category with a name and an emoji, rename one you added, or delete it. Deleting a category moves its chores to Other.</P>
      <H2>Chores for Pets</H2>
      <P><strong>Add Reminder</strong> and <strong>History</strong> are at the top of the page. On a phone or a small tablet they are in the <strong>&#8942;</strong> menu there.</P>
      <P>Add pets in <Go>Settings &gt; Family Members</Go>, under Pets. A chore or reminder can then be <strong>For</strong> a pet: a person does it, and the pet is who it is for. A daily chore can be done up to four times a day (<strong>Times a day</strong>), for feeding morning and evening. <strong>Pets, done today</strong> on the Chores page shows who did each one and when.</P>
      <H2>Copy a Chore</H2>
      <P>Open a chore with its pencil and tap <strong>Copy</strong>. The form keeps every field, such as who it is for, points and how often, so change only what differs and tap <strong>Add Chore</strong> to save it as a new chore. The original stays as it was.</P>
      <H2>Reset Day</H2>
      <P>Each chore can have a custom reset day. For weekly chores, choose which day of the week (Sun-Sat). Set this in the Add/Edit Chore modal.</P>
    </>
  );
}
