import { H2, H3, P, Li, Ul, Go } from './prims';

/** The one precedence sentence (docs/MODEL.md). */
const PRECEDENCE = 'Someone using the screen sees the dashboard for that time. Idle, it shows its idle look, and at night its night look. Away covers the screen but keeps the night\'s darkness and Screen off. Sitter covers the screen and is never turned off.';

export function ScreensHelp() {
  return (
    <>
      <P>A screen is a device with a name, such as Kitchen. A dashboard is a page of widgets, such as Main. The screen owns time and the dashboard owns content: the screen decides which dashboard it shows when, how it idles by day and at night, how much darker it goes at night, light or dark, and whether photos sit behind the dashboard. The dashboard holds its widgets, their arrangement, its text size and its photo frame arrangement, and has no sense of time.</P>
      <P>A screen is always in one of three states: <strong>In use</strong> while someone is using it, <strong>Idle</strong> once nobody has touched it for a while, and idle at <strong>Night</strong>. Two screens can show the same dashboard and each idles in its own way. Everything about a screen is set in its editor.</P>

      <H2>Setting up a screen from a phone</H2>
      <P>Open Prism on the new screen. While nobody is signed in on it, its dashboard shows a card with a QR code and a six-character code. Scan the QR code with a phone, sign in as a parent, type a name, pick a dashboard and press <strong>Set up this screen</strong>. The screen shows its dashboard in a few seconds, and nothing is typed on it. If the phone cannot scan, enter the code in <Go>Settings &gt; Screens</Go>, under the list.</P>
      <Ul>
        <Li>A code works once and lasts 10 minutes. <strong>Show a new code</strong> gets another. Only a parent can use one</Li>
        <Li>With the sign-in wall on, the code is on the sign-in page. Leave <strong>Trust it</strong> ticked on the phone, or the screen still asks for a sign-in. It may ask for your PIN again</Li>
        <Li>On a laptop, <strong>Not a wall screen</strong> puts the card away for good. To see the code again, open <Go>Settings &gt; Screens</Go> on that device and choose <strong>Set it up from a phone</strong></Li>
        <Li>A screen that opens Prism at localhost shows only the code, because a phone cannot open that address</Li>
      </Ul>

      <H2>Getting the device ready</H2>
      <P>Some things are set on the device, not in Prism. After a screen is set up from a phone, it shows them as a short list. <strong>Done</strong> puts the list away. To see it again, open <Go>More &gt; Edit layout &gt; Screen &gt; Device checklist</Go>.</P>
      <Ul>
        <Li><strong>Keep the screen awake.</strong> Set the display sleep to Never. On an iPad it is Auto-Lock, in the display settings. On Android it is the screen timeout, or Stay awake in the developer options, which works while charging. On a computer it is in the power settings. Prism darkens the screen itself when idle, as set in <Go>More &gt; Edit layout &gt; Screen &gt; When idle</Go></Li>
        <Li><strong>Pin Prism.</strong> On an iPad, turn on Guided Access in the accessibility settings. On Android, turn on app pinning in the security settings. On a computer, start the browser in kiosk mode. A stray tap or swipe then cannot leave Prism</Li>
        <Li><strong>Use a charger that keeps up.</strong> A screen that is always on can use more than a small charger gives. Look at the battery after a few hours: if it went down while plugged in, use a stronger charger and a short cable</Li>
        <Li><strong>Set brightness to about half.</strong> It is easier on the eyes in the evening, uses less power and is kinder to the panel. Turn off automatic brightness if the screen keeps changing</Li>
      </Ul>

      <H2>Naming a screen on the device</H2>
      <P>On the device itself, open <Go>More &gt; Edit layout &gt; Screen &gt; <strong>Name this screen</strong></Go>, at the top of the tab on a device with no name, and type a name such as Hallway. <strong>Edit</strong> on <strong>Normally</strong> and <strong>Add a time</strong> ask for the name the same way. If it had a name before (after a browser reset, say), pick it under <strong>Or it is</strong> to take back its name and settings. Once it is named, the button is gone. A device nobody named shows the dashboard set in <Go>Settings &gt; Screens &gt; <strong>New and unnamed screens show</strong></Go>.</P>

      <P>If <strong>Name this screen</strong> says the browser is blocking cookies, allow cookies for this site so the browser can remember its name. If the name is already listed, choose it under <strong>Or it is</strong>.</P>

      <H2><Go>Settings &gt; Screens</Go></H2>
      <P>Lists every named screen, whether it is online, and its sentence: the same one its Screen tab starts with, such as &quot;Hallway shows Main. Idle for 2 minutes, it becomes a photo frame. At night the photo frame is 50% darker.&quot; <strong>Rename</strong> and <strong>Remove</strong> are here. <strong>Edit</strong> opens that screen&apos;s editor, from the screen or from a phone, with a live picture of the screen. <strong>Done</strong> sends the changes, and a screen that is on shows them in a few seconds. To add a screen, open Prism on that device and scan the code it shows, or enter the code under the list.</P>
      <P>Below the list, <Go>Settings &gt; Screens &gt; <strong>New and unnamed screens show</strong></Go> picks the dashboard a device nobody named shows, with its idle look by day, at night, and how much darker at night. A screen named later starts with that idle and night look, then keeps its own. These save at once, like the rest of Settings.</P>

      <H2>Screen</H2>
      <P><Go>More &gt; Edit layout &gt; Screen</Go>, the first tab, is the screen&apos;s whole day. At the top, one sentence says what it does, for example &quot;Hallway shows Main. On school days it shows Bus board around bus time and stays awake for it. Idle for 2 minutes, it becomes a photo frame. At night the photo frame is 50% darker.&quot; It changes as you change the rows below, before you press Done.</P>
      <P>Under it, a strip shows today: night is shaded, each switch is a band in the colour of the swatch on its row, and a line marks now. The exact times are in the rows.</P>

      <H3>Shows</H3>
      <P><Go>More &gt; Edit layout &gt; Screen &gt; Shows</Go> lists what the screen shows, a row each. <strong>Edit</strong> on a row opens its choices.</P>
      <Ul>
        <Li><strong>Normally</strong>: the dashboard it shows outside its times. <strong>Same as new screens</strong> follows whatever <Go>Settings &gt; Screens</Go> sets for new and unnamed screens</Li>
        <Li><strong>When upright</strong>: on a tablet you turn, the dashboard it shows while it is taller than wide, as set in <Go>More &gt; Edit layout &gt; Screen &gt; Shows &gt; When upright</Go>. Turned back, it shows <strong>Normally</strong> again. <strong>Same as Normally</strong> keeps one dashboard either way. Times still win over both</Li>
        <Li><strong>Add a time</strong>: shows another dashboard from one time to another, on the days you pick</Li>
        <Li><strong>Add bus time</strong>, if bus tracking is set up (<Go>Settings &gt; Bus Tracking</Go>): shows another dashboard around a bus route&apos;s time, from some minutes before to some minutes after. Its row lists the routes and their days; with several routes, pick the ones it follows</Li>
        <Li>A row&apos;s dashboard list ends with <strong>New dashboard...</strong>, which makes one there and then</Li>
        <Li><strong>Stays awake</strong>, on each time&apos;s row: while it is on, the screen does not go idle, and one that starts while the screen is idle wakes it on that dashboard. On for bus time and off for set times to begin with</Li>
        <Li>Higher rows win where times overlap. The arrow moves a row up. A row that a higher one covers says so</Li>
      </Ul>
      <P>A dashboard you open by hand stays until the screen next goes idle, or until a time starts or ends; then the screen shows its own again. The screen never goes idle while its editor is open, on the screen or from a phone.</P>

      <H3>When idle</H3>
      <P><Go>More &gt; Edit layout &gt; Screen &gt; When idle</Go> sets how the screen idles, by day and at night.</P>
      <Ul>
        <Li><strong>Idle after</strong>: how long nobody touches the screen first: 30 sec, 1 min, 2 min (the default), 10 min, 1 hour, or Never</Li>
        <Li><strong>It shows</strong>, <strong>By day</strong>: <strong>The dashboard, quieter</strong>, <strong>A photo frame</strong>, <strong>The night sky</strong>, <strong>The weather sky</strong>, <strong>Slow colours</strong>, <strong>The season</strong> or <strong>Shuffle</strong>, which picks one of the backgrounds ticked under it each time the screen goes idle</Li>
        <Li><strong>It shows</strong>, <strong>At night</strong>: <strong>Same as by day</strong>, one of the others, or <strong>Screen off</strong></Li>
        <Li><strong>Darker</strong> at night: Not darker, 25%, 50% or 75%</Li>
        <Li><strong>Arrange the photo frame</strong>, once a photo frame is chosen, opens its arrangement on the canvas</Li>
        <Li><strong>Advanced</strong>: when night is (dusk to dawn, moved earlier or later, or set times), and the photo frame&apos;s motion: the transition effect, how often it changes, how many widgets, drift, how often the photo changes, and <strong>Outlines on the photo frame</strong> (a border around each widget, off unless you turn it on)</Li>
      </Ul>
      <P>Night changes how the screen idles. To show a different dashboard in the evening, add a time under Shows. A screen that never idles has no night look, and says so.</P>
      <P>Idle and night belong to the screen, not to the dashboard it shows, so a switch to another dashboard does not change how the screen idles. A device with no name uses the household&apos;s starting day; a screen named on it keeps that day. On a new install that is the dashboard, quieter, from dusk to dawn, 50% darker at night.</P>
      <P>{PRECEDENCE}</P>

      <H3>This screen</H3>
      <Ul>
        <Li><strong>Screen</strong>: every named screen, set to the one being edited. Pick another to edit it instead. With changes not saved, the editor asks first. The pencil beside it renames the screen: type the name and press Enter (Esc keeps the old one)</Li>
        <Li><strong>Light or dark</strong>, <strong>Photos behind the dashboard</strong> and <strong>New photo every</strong></Li>
        <Li><strong>Advanced</strong>: <strong>Orientation</strong>, <strong>Performance</strong>, <strong>On-screen keyboard</strong>, <strong>Auto-hide navigation</strong>, <strong>Full screen</strong>, <strong>Keep the screen on</strong>, <strong>Sign out after</strong> and <strong>Notices</strong>, small cards at the side of the screen when something is close</Li>
        <Li><strong>Full screen</strong>, in <Go>More &gt; Edit layout &gt; Screen &gt; Advanced</Go>, hides a tablet&apos;s status bar and navigation bar. A browser goes full screen only when someone touches the page, so it starts on the first tap after Prism loads. The tap still does what it was for. An iPhone&apos;s browser cannot go full screen</Li>
        <Li><strong>Keep the screen on</strong>, in <Go>More &gt; Edit layout &gt; Screen &gt; Advanced</Go>, stops a tablet from turning its screen off while Prism is showing. Prism still goes idle and darkens at night. It works only if the screen opens Prism at an https address. On http, set the device&apos;s own display sleep to Never</Li>
      </Ul>
      <P>These belong to the screen, and so do its seasonal theme, its pinned photos and which time zone it shows, set on the screen in Settings. Two screens can show the same dashboard, and each keeps its own times.</P>
      <P>On a device nobody named, the tab is headed <strong>New and unnamed screens</strong>: its idle rows set the idle and night look of every device nobody named, the same setting as <Go>Settings &gt; Screens &gt; <strong>New and unnamed screens show</strong></Go>, and <strong>Done</strong> saves it there. Light or dark, the photos behind the dashboard, <strong>Idle after</strong> and <strong>Advanced</strong> stay this device&apos;s own. <strong>Normally</strong> and <strong>Add a time</strong> ask for a name first.</P>
      <H2>Light or dark, and the palette</H2>
      <P>
        <strong><Go>Settings &gt; Appearance &gt; Palette</Go></strong> changes the colours. The
        palette applies to every screen in the house. Light or dark is set for each
        screen, since that depends on the room it is in: in its editor, <Go>More &gt; Edit
        layout &gt; Screen &gt; <strong>Light or dark</strong></Go>, or on the screen in
        <Go>Settings &gt; Appearance</Go>. A named screen is Light, Dark or Light by day, dark
        at night, never following a system setting, so a laptop editing it draws it as
        the screen does. A browser that is not named can also follow its system.
      </P>
      <P>
        <strong>Light by day, dark at night</strong> makes the screen dark through its
        night, whether or not anyone is using it, and light again when night ends. Night
        is the screen&apos;s own, set in <Go>More &gt; Edit layout &gt; Screen &gt; When idle
        &gt; Advanced &gt; <strong>Night is</strong></Go>: dusk to dawn at the household
        location with its offsets, or set times. It is the same night the screen idles by.
      </P>
      <P>
        <Go>Settings &gt; Appearance &gt; <strong>New screens start as</strong></Go> (Light, Dark or
        Light by day, dark at night) is what a screen named with no choice of its own starts as, and what a browser
        nobody named uses. Screens already named keep theirs.
      </P>
      <P>
        If a palette ever makes Prism hard to read, add <code>?theme=default</code> to the
        address to reset it. That works on a screen with no keyboard.
      </P>
      <H2>Signing out when nobody is there</H2>
      <P>
        <strong>Sign out after</strong>, in <Go>More &gt; Edit layout &gt; Screen &gt; Advanced</Go>,
        controls how long the screen can sit untouched before it stops being signed in as
        whoever last used it. Thirty minutes by default; you can change it or turn it off.
      </P>
      <P>
        Nothing disappears when it happens. The calendar, tasks and messages stay on
        screen for anyone to read. What comes back is the PIN prompt on anything that
        changes something, so a task added on the screen is added by whoever is
        actually standing there.
      </P>
    </>
  );
}
