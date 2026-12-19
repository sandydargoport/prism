import { H2, P, Li, Ul, Go } from './prims';

export function CalDAVHelp() {
  return (
    <>
      <P>Connect Apple iCloud, or any CalDAV / CardDAV server (e.g. Nextcloud), for private calendars, Reminders, and contact birthdays.</P>
      <H2>Setup</H2>
      <Ul>
        <Li>Create an <strong>app-specific password</strong> at appleid.apple.com (your normal Apple password won&apos;t work)</Li>
        <Li>In <strong><Go>Settings &gt; Integrations</Go></strong>, open the <strong>Apple iCloud / CalDAV</strong> card and choose <strong>Connect server</strong></Li>
        <Li>Server URL is <code>caldav.icloud.com</code> for iCloud; enter your Apple ID and the app-specific password</Li>
      </Ul>
      <H2>What syncs</H2>
      <Ul>
        <Li>Calendars and events; Reminders (as tasks); optional contact <strong>birthdays</strong></Li>
        <Li>New events and edits made in Prism reach the CalDAV server, repeating events too. For one occurrence of a repeating event, a change to its text goes to the whole series, and a change to its time stays in Prism</Li>
        <Li><strong>Deleting a single (non-recurring) synced event in Prism removes it from the server too</strong>. This is destructive upstream. Deleting a repeating event removes it only in Prism.</Li>
      </Ul>
    </>
  );
}
