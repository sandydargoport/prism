import { P, Go } from './prims';

export function MobileDashboardHelp() {
  return (
    <>
      <P>On a phone, Glance shows a page of its own: the time and the weather on top, then today as a list (Next, then Later today), the coming days as sentences, and the chores and shopping lines. Tap an event to open it.</P>
      <P>Any other dashboard shows a single column of summary cards for weather, calendar, chores, tasks, shopping, meals, messages, and birthdays. Tap a card to open the full page for that feature. While the bus is moving, the Bus Tracker card shows it on a small map, and a tap opens the full live map.</P>
      <P>The round button at the bottom right is the page&apos;s Add and nothing else. A page with nothing to add, the dashboard among them, has no round button.</P>
      <P>On a dashboard of cards, <Go phone>More &gt; This phone &gt; <strong>Cards</strong></Go> lists every card so you can hide the ones you do not use or bring back a hidden one, and choose <strong>Rows</strong> or <strong>Tiles</strong>. <Go phone>More &gt; This phone &gt; <strong>Reorder</strong></Go> lets you drag the cards into a new order; tap <strong>Done</strong> on the bar above the dock when finished. Both are saved on that phone only.</P>
      <P>Sign in is in More.</P>
    </>
  );
}
