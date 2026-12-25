import { H2, P, Li, Ul, Go } from './prims';

export function CalendarHelp({ isMobile }: { isMobile: boolean }) {
  return (
    <>
      <P>View and manage events from Google Calendar, Microsoft, and local calendars.</P>

      <H2>Personal &amp; Family calendars (no setup needed)</H2>
      <P>Every family member automatically gets their own personal calendar, plus a shared <strong>Family</strong> calendar, so you can add and assign events right away without connecting anything. Connected accounts (below) simply layer on top.</P>

      <H2>Setting Up Connected Calendars</H2>
      <P>Connect Google, Microsoft, or Apple/CalDAV calendars in <strong><Go>Settings &gt; Integrations</Go></strong> (Google Calendar via OAuth; Apple iCloud via the CalDAV card). Once connected, open the Calendar page and choose <strong>Manage calendars</strong> in its <strong>View</strong> menu (on a phone, it is in the header menu: <Go phone>Calendar &gt; header menu &gt; <strong>Manage calendars</strong></Go>). There you can:</P>
      <Ul>
        <Li><strong>Enable/disable</strong> individual calendars from showing on the dashboard</Li>
        <Li><strong>Assign to a family member</strong>: each calendar is linked to a person or marked as &quot;Family&quot; (shared)</Li>
        <Li><strong>Set display names</strong>: customize how a calendar appears in the UI</Li>
        <Li><strong>Change colors</strong>: override the default color for any calendar</Li>
        <Li><strong>Show its events only as &quot;Busy&quot;</strong>: each shows at its time as &quot;Busy&quot;, with no title, description or place</Li>
        <Li><strong>Birthdays as name and age</strong>: a birthday on that calendar reads as the person&apos;s name and age</Li>
        <Li><strong>Hide today&apos;s events after</strong> a time of day</Li>
      </Ul>
      <P>Google Calendar is <strong>two-way</strong>: events you add, edit, or delete in Prism are pushed back to the connected Google calendar.</P>

      <H2>Events</H2>
      <P>Tap any event to open it. The sheet has <strong>Edit</strong> and <strong>Delete</strong>, and <strong>Copy</strong>, which opens a new event filled in from this one (title, place, notes, calendar, times, reminder and repeat) so you only change the date or time. <strong>Count down to this</strong> adds the event to the dashboard&apos;s Countdown widget, adding the widget if the dashboard has none (see Countdown under Dashboard). It also has <strong>Hide in Prism</strong>, which hides the event here but leaves it in its calendar; for a repeating event, choose <strong>This event</strong> or <strong>Every event in the series</strong>. Hiding takes a parent&apos;s PIN. Manage calendars lists hidden events under <strong>Hidden events</strong>, to unhide them.</P>
      <P><strong>Repeat</strong> offers Daily, Weekly, Every weekday, Monthly, Yearly and <strong>Custom…</strong>: every so many days, weeks, months or years, on the weekdays you choose, on a day of the month or a day such as &quot;the third Wednesday&quot;, and ending never, on a date, or after a number of times.</P>

      <H2>Moving Items to Another Day</H2>
      <P>With <Go from="Calendar > View > Display"><strong>Cards</strong></Go> on, drag a meal, chore or task to another day to move it. On a touch screen, press and hold it for half a second first; a swipe that starts on it scrolls the calendar.</P>

      <H2>Past Events</H2>
      <P>Events that have ended are dimmed in every view. In Manage calendars, <Go from="Calendar > View > Manage calendars"><strong>Past Events</strong> &gt; <strong>Hide ended events in the agenda and list</strong></Go> clears them out of the agenda and list views.</P>
      <P>On a dashboard, a calendar widget showing the agenda opens at the next event: the one happening now, or the next to start. The day&apos;s heading and its all-day events stay pinned at the top, with the last event that is over just below them, dimmed; scroll up to see the rest. All-day events never count as the next event, but a day that still has an all-day event is never skipped: when that is all it has left, the list opens at that day. When an event ends, the list moves on by itself; after you scroll it, it goes back about 30 seconds after you stop. A list that fits does not scroll. The Calendar page agenda still starts at the top.</P>

      <H2>Calendar Groups &amp; Columns</H2>
      <P>In Day and List views, events are organized into <strong>columns by calendar group</strong>. Groups are created automatically based on your calendar assignments:</P>
      <Ul>
        <Li>The <strong>Family</strong> group always appears first (for shared/family calendars)</Li>
        <Li><strong>Person columns</strong> appear after Family, ordered by the family member sort order in <Go>Settings &gt; Family Members</Go></Li>
        <Li>Reorder family members in Settings to change the column order</Li>
        <Li>Use the <strong>Merge/Split</strong> toggle to combine all events into a single column or separate by person</Li>
      </Ul>
      <P>A row of person dots under the header shows or hides each group&apos;s events: a shown one is its dot and name, a hidden one fades to a ring. <strong>All</strong> shows everything.</P>

      <H2>Color Coding</H2>
      <P>Events inherit their color from the calendar source they belong to. When calendars are assigned to family members, each person&apos;s events appear in their column with the calendar&apos;s color. You can customize colors per calendar in <strong>Manage calendars</strong>. Meals placed on the calendar are marked with a small utensils icon so they stand out from ordinary events.</P>

      {!isMobile && (
        <>
          <H2>Views</H2>
          <P>Agenda, Day, List, Schedule, 2 Weeks, Month, and 3 Months. Pick one from the view picker in the header. The <strong>View</strong> menu has <strong>Grid lines</strong> (on unless you turn it off: the lines between days and hours in every view, and in Agenda the line beside each day and each card&apos;s outline), <strong>Cards</strong> or <strong>Inline blocks</strong> for how events are drawn, <strong>Notes column</strong>, <strong>Merge calendars</strong> and <strong>Reset to defaults</strong>.</P>

          <H2>Calendar Notes</H2>
          <P>Turn on <strong>Notes column</strong> in the View menu (on a tablet, the button with sliders) to show a notes panel alongside Day or List views. Notes are day-tied, shared across the family, and support formatting shortcuts: Ctrl+B bold, Ctrl+I italic, Ctrl+U underline, Ctrl+Shift+S strikethrough, Ctrl+Shift+L bullet list. Type &quot;- &quot; at the start of a line to auto-convert to a bullet.</P>

          <H2>Hidden Hours</H2>
          <P>Hide a time range from day and week views (e.g., midnight to 6 AM). The remaining hours auto-resize to fill the available space. <strong>Auto-fit</strong> hides the empty hours before and after what is on the calendar, and is how a new install starts. Set the range in <strong>Manage calendars</strong> (Calendar Hours), and toggle visibility with the clock button in calendar views.</P>
        </>
      )}

      <H2>Navigation</H2>
      <P>Use Previous/Next arrows or swipe left/right on touch devices. Tap &quot;Today&quot; to jump back to the current date.</P>
    </>
  );
}
