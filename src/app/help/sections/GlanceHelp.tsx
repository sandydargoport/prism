import { H2, P, Li, Ul, Go } from './prims';

export function GlanceHelp() {
  return (
    <>
      <P>Glance is the built-in front page. It shows the day as one scene over your photos: the clock and the date, the weather, <strong>Next</strong> and <strong>Later today</strong>, and the coming days written as sentences. Tap an event to open it. What is finished takes less room: an event that has ended moves under <strong>Earlier today</strong>, fainter, and once every chore is ticked the chores line becomes one small <strong>All done today</strong>.</P>
      <P>Quiet lines sit at the bottom right. One says how many chores are left, with a ring to tick each one. One says how many tasks are due today or overdue, with a ring to tick each, once <strong>Tasks due</strong> is turned on. One gives the shopping list&apos;s count, with a plus to add to it. When a birthday is near, one offers to put mailing a card on the to-do list, with <strong>Add it</strong> or <strong>Not now</strong>. A line with nothing to say drops out.</P>

      <H2>Choosing what it shows</H2>
      <P>Glance places each part where it belongs, so you choose what shows and it finds the spot. Open <Go>More &gt; Edit layout &gt; Widgets</Go>:</P>
      <Ul>
        <Li><strong>Show</strong> turns a part on or off: Clock and date, Weather, The day and the coming days, Birthday nudge, Chores left, Shopping list, and Tasks due (off until you turn it on)</Li>
        <Li><strong>Stays when idle</strong> keeps a part on screen when the screen is idle</Li>
        <Li>With two or more shopping lists, the <strong>Shopping list</strong> row has a choice of which list the line counts. The plus then adds to that list</Li>
        <Li><strong>Show the day as an arc</strong> draws the sun&apos;s path across the day, with the moon on it at night</Li>
        <Li><strong>Days ahead</strong> (1 to 7) and <strong>Text size</strong> (Normal, Large, Larger)</Li>
      </Ul>
      <P>Glance is built in. It cannot be deleted. In <Go>More &gt; Edit layout</Go>, the header menu&apos;s <strong>Reset</strong> puts it back as it came, and <strong>Make a copy</strong> starts a dashboard of your own from it. If Glance is not there yet, the header menu offers <strong>Add Glance</strong>. Look holds its text size only, since Glance has no cards.</P>
      <H2>Idle and night</H2>
      <P>When the screen is idle, Glance shows the dashboard, quieter: the parts not set to stay fade away. At night the words turn a warm ink over a darker photo.</P>
    </>
  );
}
