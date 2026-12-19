import { H2, P, Li, Ul, Go } from './prims';

export function GettingStarted() {
  return (
    <>
      <P>Prism is a free, self-hosted family dashboard that brings together calendars, tasks, chores, shopping lists, meals, photos, and more into one shared hub.</P>
      <H2>First-Time Setup</H2>
      <P>The setup wizard asks for your family, a <strong>calendar link</strong> (a webcal:// or .ics address; add as many as you like) and a look: <strong>Photo</strong>, <strong>Night</strong> or <strong>Paper</strong>. It ends on <strong>Glance</strong>, the built-in front page. A new install hides Wishes, Travel and Weekend; turn them on in <Go>Settings &gt; Features</Go>.</P>
      <Ul>
        <Li><strong>Add family members</strong> in <Go>Settings &gt; Family Members</Go></Li>
        <Li><strong>Set a PIN</strong> (4 or 6 digits) for each member, chosen during the setup wizard on a fresh install, or later in <Go>Settings &gt; Security</Go>. Each member&apos;s PIN length is independent; there is no shared family PIN.</Li>
        <Li><strong>Or an alphanumeric PIN</strong>: a member can sign in with a passcode of 6 to 12 lowercase letters and numbers instead. Edit the member in <Go>Settings &gt; Family Members</Go> and choose <strong>Passcode</strong> under <strong>Signs in with</strong>.</Li>
        <Li><strong>Connect integrations</strong> (Google, Microsoft, Apple/CalDAV, weather) in <Go>Settings &gt; Integrations</Go></Li>
        <Li><strong>Change what the front page shows</strong> from <Go>More &gt; Edit layout</Go></Li>
        <Li><strong>Install as an app</strong> on phones and tablets for quick access</Li>
      </Ul>
      <H2>Logging In</H2>
      <P>Tap a family member&apos;s avatar, then enter their PIN (4 or 6 digits, depending on how it was set). It auto-submits once the PIN is complete. Keyboard input (0-9, Backspace) also works.</P>
      <P>For a member with an alphanumeric PIN, tap <strong>ABC</strong> on the pad to show the letters, and <strong>123</strong> to go back to the numbers. Letters can be typed on a keyboard too.</P>
    </>
  );
}
