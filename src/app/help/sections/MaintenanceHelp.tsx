import { P, Li, Ul, Go } from './prims';

export function MaintenanceHelp() {
  return (
    <>
      <P>Reminders for jobs that come round every few months, like the furnace filter or an oil change. Open <Go>More &gt; Maintenance</Go>.</P>
      <Ul>
        <Li><strong>Add reminder</strong>: Give it a name, a category (Car, Home, Appliance, Yard or Other), how often it repeats and when it is next due</Li>
        <Li><strong>Next due</strong>: The soonest is at the top; anything overdue says so in red</Li>
        <Li><strong>Mark done</strong>: Records who did it and moves the next due date on by the reminder&apos;s schedule</Li>
        <Li><strong>Edit or delete</strong>: Tap the pencil on a reminder; Delete is in the edit form</Li>
        <Li><strong>Widget</strong>: Add the Maintenance widget in <Go>More &gt; Edit layout &gt; Widgets</Go> to see what is due in the next two weeks</Li>
      </Ul>
    </>
  );
}
