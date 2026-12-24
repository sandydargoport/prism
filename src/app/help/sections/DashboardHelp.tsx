import { H2, P, Li, Ul, Go } from './prims';

export function DashboardHelp() {
  return (
    <>
      <P>A dashboard of your own places widgets on a 48-column grid. Glance, the built-in front page, places its parts itself (see the Glance help section).</P>

      <H2>Available Widgets</H2>
      <P>Clock, Weather, Calendar, Tasks, Chores, Shopping, Meals, Messages, Photos, Points/Goals, Birthdays, Countdown, Sun arc, WiFi, Wishes, and Bus Tracker.</P>
      <H2>Countdown</H2>
      <P>The Countdown widget shows one big number: the days until a date (&quot;12 days until Vacation&quot;) or, once the date has passed, the days since it (&quot;3 days since the last haircut&quot;). On the day it says <strong>Today!</strong>. Days are counted in the household time zone and turn over at midnight.</P>
      <P>One Countdown can count to several dates. Add them in <Go>More &gt; Edit layout &gt; Widgets</Go>, on the Countdown, under <strong>More dates</strong>. The nearest date is the big number and the others are rows under it, with dates already passed last.</P>
      <P>Add it in <Go>More &gt; Edit layout &gt; Widgets</Go>, then pick it to set it up under <strong>Counts to</strong>: a <strong>Label</strong>, and a <strong>Date</strong> with an optional <strong>Time</strong>, or <strong>From a calendar event</strong> to take the date from an upcoming event, which it then follows if the event moves. With <strong>Show hours under a day</strong> on and a time set, the last day counts down in hours and minutes. On a phone it is a card like the others, shown or hidden in <Go phone>More &gt; This phone &gt; <strong>Cards</strong></Go>.</P>
      <P>To count down to an event, tap it to open its sheet and choose <strong>Count down to this</strong>. The Countdown on the dashboard this screen shows then counts to that event as well, keeping any date it already counts to, and one is added if the dashboard has none. Where no dashboard is in use, such as on a phone, the household&apos;s default dashboard gets it. It takes a parent&apos;s PIN.</P>

      <H2>Sun arc</H2>
      <P>The Sun arc widget draws today as the sun&apos;s path, the same arc Glance can show: the sun where it is now, and each of today&apos;s timed events as a bead on the path, with the ones still ahead labelled. Sunrise and sunset come from the weather. Add it in <Go>More &gt; Edit layout &gt; Widgets</Go>; the arc fills whatever size you give the widget.</P>

      <H2>WiFi</H2>
      <P>The WiFi widget shows a QR code that joins your WiFi network when a phone&apos;s camera scans it, with the network&apos;s name under it. It uses the network saved in <Go>Settings &gt; Babysitter Info</Go>, so there is nothing to enter again, and it never shows the password in words. Add it in <Go>More &gt; Edit layout &gt; Widgets</Go>. Anyone who can see the screen can join the network, so use a guest network.</P>

      <H2>Opening the Editor</H2>
      <P>Open <Go>More &gt; Edit layout</Go> (parents only). The editor shows the dashboard on a canvas, with a header above it and a panel beside it.</P>
      <P>The header says which screen you are editing, after <strong>Screen</strong>, and which dashboard the canvas has open, after <strong>Editing</strong>, for example &quot;Screen Hallway screen · Editing Main dashboard&quot;. Pick another screen to edit it, or the pencil beside its name to rename it (that saves at once). On a named screen, <strong>Editing</strong> lists the dashboards that screen shows first (Normally, then its times), and any other dashboard under <strong>Other dashboards...</strong>, which opens it with no screen. Picking one never changes what the screen shows, which is <Go from="More > Edit layout">Screen &gt; Shows &gt; Normally</Go>. Under the header a line names every screen that shows the dashboard, for example &quot;Main is shown on: Den, Hall&quot;, since a change reaches them all; after <strong>Done</strong>, <strong>Saved</strong> names them too. The back link in the top-left corner asks <strong>Save</strong>, <strong>Discard</strong> or <strong>Stay</strong> when there are changes not saved. The <strong>...</strong> menu holds the dashboard&apos;s jobs: <strong>New dashboard</strong>, <strong>Make a copy</strong>, <strong>Rename</strong>, <strong>Export</strong>, <strong>Import</strong>, <strong>Share to the gallery</strong>, <strong>Reset</strong> and <strong>Delete</strong>.</P>
      <P>The panel has three tabs, each opening with a line that says whose settings it holds:</P>
      <Ul>
        <Li><strong>Screen</strong> (&quot;Hallway · This screen&quot;): the screen&apos;s whole day: what it shows when, how it idles by day and at night, light or dark, and its own settings (see the Screens help section). On a device with no name it is headed &quot;New and unnamed screens&quot; and sets their idle and night look. Editing a dashboard with no screen from a named device, there is no Screen tab</Li>
        <Li><strong>Widgets</strong> (&quot;Main · Every screen that shows it&quot;): show or hide each widget and set its place, the selected widget&apos;s own settings, <strong>Start from a template</strong> and <strong>Browse the community gallery</strong></Li>
        <Li><strong>Look</strong> (the same): the dashboard&apos;s <strong>Text size</strong>, and one <strong>Fill</strong>, <strong>Outline</strong> and <strong>Text</strong> colour for all its widgets</Li>
      </Ul>
      <P>A section ends with at most one fold named <strong>Advanced</strong>, which holds the rest.</P>
      <P>Over the canvas, under <strong>Preview</strong>, two toggles pick which of the screen&apos;s four states it draws: <strong>In use</strong> or <strong>Idle</strong>, and, while Idle, <strong>Day</strong> or <strong>Night</strong>. They change only the picture, never the screen; <strong>Set the screen&apos;s idle and night</strong> beside them opens the Screen tab, where the screen&apos;s own are set. Each is drawn as the screen draws it: idle, the photo frame over its photo, the night sky, or the dashboard with the widgets that do not stay faded; at night, as much darker as the screen is set to go, over every look; Glance in use at night under its night veil (on Glance, Day or Night shows while In use too). The line under the canvas names what is drawn and the screen&apos;s size, for example &quot;Main, idle, at night: a photo frame, 50% darker. 1280 x 800.&quot; The editor always opens on In use, by day.</P>
      <P>Everything in the editor waits for <strong>Done</strong>, which saves it all; <strong>Cancel</strong> leaves without saving any of it. A dot on a tab means it has changes not saved yet, and <strong>Unsaved changes</strong> beside Done says so for the editor as a whole. The header menu&apos;s jobs that make, copy, delete or import a dashboard are their own actions, and Rename saves at once.</P>
      <P>Opening another dashboard (Editing, in the header) or another screen (the screen&apos;s drop-down, in the header) with changes not saved asks first: <strong>Save and switch</strong>, <strong>Discard</strong> or <strong>Stay</strong>.</P>

      <H2>Arranging Widgets</H2>
      <Ul>
        <Li><strong>Drag</strong> a widget to move it; the first drag moves it and selects it. Tap it again for resize mode, then drag its corner handles</Li>
        <Li>On a phone, the picture of the screen stays at the top and is only a preview. Tap a widget in the list, or on the picture, then use the buttons under its name: <strong>Left</strong>, <strong>Right</strong>, <strong>Up</strong> and <strong>Down</strong> move it, and <strong>Narrower</strong>, <strong>Wider</strong>, <strong>Shorter</strong> and <strong>Taller</strong> size it. Hold a button to keep going</Li>
        <Li><Go>More &gt; Edit layout &gt; Widgets &gt; <strong>+ Add widget</strong></Go> puts the widget inside the screen, smaller when its own size has no room, and selects it with its settings open. <strong>Exact position</strong>, under the list, sets a widget&apos;s place and size by number</Li>
        <Li>A widget dropped on another is tinted red with the one under it, and a line under the canvas and beside <strong>Done</strong> names both, for example &quot;Clock overlaps Chores.&quot;</Li>
        <Li>A widget past the bottom of the screen makes the screen shrink the whole dashboard to fit. <strong>Done</strong> asks first and names it; <strong>Cancel</strong> goes back to arranging</Li>
        <Li>Pick a widget on the screen or in the list in the <strong>Widgets</strong> panel (<Go>More &gt; Edit layout &gt; Widgets</Go>); its settings are below the list, and Widgets comes forward if another panel is open. The &times; beside a name in the list hides that widget. The settings are <strong>Fill</strong> and <strong>Outline</strong> colour and opacity, <strong>Text</strong> colour, size and, for the clock and weather, <strong>Align</strong>, the calendar&apos;s <strong>Grid</strong>, <strong>Stays when idle</strong> (on, it stays when the screen is idle as the dashboard, quieter; off, it fades), <strong>Hide when empty</strong> (hidden while it has nothing to show) and <strong>Hide first on a small screen</strong>. The canvas shows only the screen</Li>
        <Li><strong>Apply to all widgets</strong>, under Fill, Outline and Text (<Go from="More">Edit layout &gt; Widgets</Go>, with a widget picked), puts that widget&apos;s fill, outline, or text colour and size on every widget, and says how many differ. A widget added new takes the look the others all share</Li>
        <Li><Go>More &gt; Edit layout &gt; Look &gt; <strong>All widgets</strong></Go> sets one fill, outline or text colour for every widget at once: what you pick goes on every widget on the canvas straight away, in the same words as a single widget&apos;s Fill, Outline and Text, and <strong>Done</strong> saves it. Each row says how many widgets differ. To turn outlines off everywhere, pick <strong>None</strong> under Outline</Li>
        <Li>With a widget selected, <strong>Delete</strong> or <strong>Backspace</strong> removes it (the toast has Undo), and the arrow keys move it, or resize it in resize mode</Li>
      </Ul>

      <H2>Starter Templates</H2>
      <P><Go from="More > Edit layout">Widgets &gt; <strong>Start from a template</strong></Go> offers six built-in dashboards: <strong>Family Central</strong>, <strong>Calendar Focus</strong>, <strong>Command Center</strong>, <strong>Meal Planner</strong>, <strong>School Mornings</strong>, and a photo-forward <strong>Ambient</strong>. Each is built around a single hero widget (usually the calendar) with the other widgets sized to their natural shape and grouped into a couple of balanced zones, a starting point you then rearrange. A template asks first, since it replaces every widget with its place, fill, outline and text. Every template ships in both landscape and portrait versions, and the photo frame has its own matching set.</P>

      <H2>Text Size</H2>
      <P><Go>More &gt; Edit layout &gt; Look &gt; <strong>Text size</strong></Go> sets how large everything reads on this dashboard, from 75% to 150%, on every screen that shows it. It scales the whole board at once, separately from each widget&apos;s own text size, and does not change other pages. The canvas shows it at once; Done saves it.</P>

      <H2>Seeing It at a Screen Size</H2>
      <P>To see the layout at another screen&apos;s size, use <strong>Shown at</strong> above the canvas. Ctrl+Shift+M hides the editor and shows the layout as it will appear. <strong>Show Nav</strong> or <strong>Hide Nav</strong> shows it with or without the bar along the bottom; <strong>Exit Preview</strong> goes back to the editor.</P>
      <P>Each screen chooses how the bar behaves on a dashboard with <strong>Auto-hide navigation</strong>, in Screen under <strong>Advanced</strong>. On, the bar is out of sight: a tap anywhere brings up a small <strong>Menu</strong> tab on the bottom edge, and a tap on the tab or pulling it up brings the bar. Off, it stays on screen and the dashboard ends above it.</P>

      <H2>Photo Frame Arrangement</H2>
      <P>Each dashboard has its own arrangement for when the screen is idle over photos or the night sky. In <Go>More &gt; Edit layout &gt; Screen &gt; When idle</Go>, choose <strong>A photo frame</strong> or <strong>The night sky</strong>, then <strong>Arrange the photo frame</strong>: the canvas shows it idle and Widgets opens to arrange what shows over it, with <strong>Copy from the dashboard</strong> to start from the dashboard&apos;s widgets and <strong>Back to the dashboard</strong>. <strong>Idle after</strong>, in the same place, sets how long the screen waits. The photo frame templates keep the calendar, or tonight&apos;s meals, as the hero, with small clock, weather, and message accents floating over one clean photo region so the wallpaper stays the star.</P>

      <H2>Import, Export &amp; Community Layouts</H2>
      <Ul>
        <Li><strong>Community gallery</strong>: <Go from="More > Edit layout">Widgets &gt; <strong>Browse the community gallery</strong></Go> shows layouts shared by other Prism users. Search by name and filter by <strong>orientation</strong> (Landscape/Portrait, pre-set to the dashboard you&apos;re editing), preview each as a thumbnail, then <strong>Apply layout</strong>, which asks first, since it replaces every widget and its look.</Li>
        <Li><strong>Share</strong>: Submit your own layout (<Go from="More > Edit layout">the header menu &gt; Share to the gallery</Go>). Fill in the details and submit; Prism opens a pre-filled submission, and once it&apos;s approved your layout appears in the gallery.</Li>
        <Li><strong>Export</strong>: Copy your current layout as JSON to share it directly (<Go from="More > Edit layout">the header menu &gt; Export</Go>)</Li>
        <Li><strong>Import</strong>: Paste a layout JSON to load someone else&apos;s design (<Go from="More > Edit layout">the header menu &gt; Import</Go>)</Li>
        <Li><strong>Reset</strong>: Start again from the default arrangement (<Go from="More > Edit layout">the header menu &gt; Reset</Go>). Cancel still leaves without saving</Li>
      </Ul>

      <H2>Multiple Dashboards</H2>
      <P>Create separate dashboards for different rooms or screens. <strong>Editing</strong>, in the editor&apos;s header, lists them all; pick one to edit it, or <Go from="More > Edit layout">the header menu &gt; <strong>New dashboard</strong></Go> to create one.</P>
      <Ul>
        <Li>The dashboard new and unnamed screens show lives at <strong>/</strong>: pick it in <Go>Settings &gt; Screens &gt; <strong>New and unnamed screens show</strong></Go></Li>
        <Li>Named dashboards get URLs like <strong>/d/kitchen</strong> or <strong>/d/living-room</strong></Li>
        <Li>Each has its own widget layout, photo frame arrangement and text size</Li>
        <Li>Each named screen picks the dashboard it shows in its editor: <Go from="More > Edit layout">Screen &gt; Shows &gt; Normally</Go></Li>
      </Ul>
    </>
  );
}
