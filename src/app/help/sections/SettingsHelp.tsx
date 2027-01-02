import { H3, P, Li, Ul, Go } from './prims';

export function SettingsHelp() {
  return (
    <>
      <P>Configure Prism to fit your family&apos;s needs. Open Settings from More to find these sections:</P>
      <H3>Family Members</H3>
      <P>Add, edit, or remove members. Set names, colors, avatars, roles, and whether each signs in with a PIN or an alphanumeric PIN (<strong>Signs in with</strong>: PIN or Passcode). Pets are added here too.</P>
      <H3>Security</H3>
      <P>Set or change each member&apos;s PIN (4 or 6 digits) or passcode (6 to 12 letters and numbers). <strong>Require the PIN for every change</strong> decides whether a wall can tick without one (see Roles &amp; Permissions). <strong>Signed-in devices</strong> keeps this device signed in, and signs out any other device signed in as you. Generate API tokens for external integrations. Each token carries a <strong>scope</strong>; pick the smallest that works (&quot;Voice API only (recommended)&quot; for Alexa / Home Assistant, or &quot;Full access (legacy)&quot;).</P>
      <H3>General</H3>
      <Ul>
        <Li><strong>Weather location</strong>: Set by ZIP / postal code</Li>
        <Li><strong>Week Starts On</strong>: Sunday or Monday</Li>
      </Ul>
      <H3>Integrations</H3>
      <P>One place to connect providers (Google, Microsoft, Apple iCloud / CalDAV, Kroger, and more) shown as provider cards. Task, Shopping, and Wish List sync are configured per-list inside the Microsoft or Google card. (Old &quot;Connected Accounts&quot; / &quot;Task Sync&quot; / &quot;Shopping Sync&quot; links redirect here.)</P>
      <H3>Appearance</H3>
      <P>Three groups:</P>
      <Ul>
        <Li><strong>Look</strong>: Color Scheme (this screen&apos;s Light, Dark or Light by day, dark at night, System too on a browser that is not named, New screens start as, and the palette) and Seasonal Theme</Li>
        <Li><strong>Background and away</strong>: Background Wallpaper, Away mode and Night sky</Li>
        <Li><strong>All screens</strong>: Units and Language</Li>
      </Ul>
      <P>A screen&apos;s own settings, like how long it waits before going idle, its orientation, performance and on-screen keyboard, are in its editor: <Go>More &gt; Edit layout</Go> on the screen, or <Go phone>More &gt; Edit a screen</Go> from a phone.</P>
      <H3>Screens</H3>
      <P>Every named screen, whether it is online, and its sentence: what it shows, its times, and how it idles by day and at night. <strong>Rename</strong> or <strong>Remove</strong> a screen here. <strong>Edit</strong> opens any screen&apos;s editor with a live picture of it; from a phone, <Go phone>More &gt; Edit a screen</Go> gets there too. To add a screen, open Prism on that device and choose <Go>More &gt; Edit layout &gt; Screen &gt; Name this screen</Go>. A named screen keeps its settings with its name, so a reset browser can take them back. <strong>New and unnamed screens show</strong>, below the list, sets the dashboard a device nobody named shows and its idle and night look.</P>
      <H3>This Screen</H3>
      <P><Go>More &gt; Edit layout &gt; Screen &gt; <strong>Advanced</strong></Go> holds the screen&apos;s own settings:</P>
      <Ul>
        <Li><strong>Performance</strong>: Auto, Full, Reduced or Minimal</Li>
        <Li><strong>On-screen keyboard</strong>: Use household setting, Always or Never</Li>
        <Li><strong>Orientation</strong>: Detect, Landscape or Portrait</Li>
        <Li><strong>Auto-hide navigation</strong>: whether the bar on a dashboard is out of sight until a tap brings up the Menu tab</Li>
        <Li><strong>Full screen</strong>: whether a tap hides the device&apos;s status bar and navigation bar</Li>
        <Li><strong>Keep the screen on</strong>: whether the device is kept from turning its screen off while Prism is showing. It needs an https address</Li>
        <Li><strong>Sign out after</strong>: how long it stays signed in untouched</Li>
        <Li><strong>Notices</strong>: small cards at the side of the screen when something is close</Li>
      </Ul>
      <H3>Photos</H3>
      <P>Add photo sources (OneDrive, Immich), pick sync folders, pin one photo behind the dashboard or in the photo frame (Pinned Photos), and turn on photo captions and <strong>On this day</strong> (Captions and On this day).</P>
      <H3>Bus Tracking</H3>
      <P>Connect Gmail and discover bus routes for the Bus Tracker widget, and set each route&apos;s <strong>Minutes to walk to the stop</strong> (see the Bus Tracking help section).</P>
      <H3>Input</H3>
      <P>The household&apos;s on-screen keyboard (<strong>Enable on-screen keyboard</strong>), voice-to-text, <strong>Tap a task to complete it</strong>, and USB / camera barcode scanning options. Each screen can override the keyboard in <Go>More &gt; Edit layout &gt; Screen &gt; Advanced</Go>.</P>
      <H3>Features</H3>
      <P>Turn pages on or off, and choose which pages sit on the bar (<strong>On the dock</strong>): Home and up to five more. <strong>Dock order</strong> below lists them left to right; the up and down arrows move a page. The rest are in More. Dashboard and Settings are always visible, and a hidden page can still be reached by its address.</P>
      <H3>Babysitter Info</H3>
      <P>Emergency contacts, house info, and rules shown in Babysitter Mode.</P>
      <H3>Backups &amp; Data</H3>
      <P>Create, download, and restore database backups.</P>
      <H3>Activity Log</H3>
      <P>Review a log of significant actions taken in Prism. Each wrong PIN is listed as <strong>pin_failed</strong>, with the member and the device it came from. When a member has had more than 10 wrong PINs in a day, <Go>Settings &gt; Security</Go> says so under their PIN.</P>
      <H3>About</H3>
      <P><Go>Settings &gt; About</Go> shows the version and has <strong>Update Prism</strong>. On a Docker install where <span className="font-mono">sudo ./scripts/install-updater.sh</span> was run once on the computer Prism runs on, <strong>Update now</strong> updates Prism from here; Prism goes offline for a few minutes and the page offers <strong>Reload</strong> when it is back. Without that, the card shows the command to run there. On Home Assistant, update from the Prism add-on&apos;s page in Home Assistant, where <strong>Auto update</strong> keeps it current.</P>
    </>
  );
}
