import { H2, P, Go } from './prims';

export function IntegrationsHelp() {
  return (
    <>
      <P>Everything connects from one place: <strong><Go>Settings &gt; Integrations</Go></strong>, shown as provider cards.</P>
      <H2>Google Calendar</H2>
      <P>Connect in <Go>Settings &gt; Integrations</Go> (Google card). <strong>Two-way sync</strong>: events you add, edit, or delete in Prism are pushed back to the connected Google calendar.</P>
      <H2>Microsoft To Do</H2>
      <P>Bidirectional sync for Tasks, Shopping Lists, and Wish Lists, with newest-wins conflict resolution. Connect the Microsoft card, then turn on sync per-list inside that card. A task&apos;s steps come in as subtasks.</P>
      <H2>Google Tasks</H2>
      <P>An alternative task provider. Connect Google Tasks from the Google card and map it to a task list. Subtasks come in under their task.</P>
      <P>On an install with no public web address, connect the first list with <strong>Connect without a public URL (advanced)</strong> on the Google card. After that, <strong>Connect</strong> on any other list in <Go>Settings &gt; Integrations &gt; Google</Go> opens the list picker with the token Prism already has, so there is nothing to paste again.</P>
      <H2>Apple iCloud / CalDAV</H2>
      <P>Connect iCloud (or any CalDAV server) for calendars, Reminders, and optional contact birthdays. See the <strong>Apple iCloud (CalDAV)</strong> help section for setup. New events and edits you make in Prism, repeating events too, are written to the calendar, and deleting a single (non-recurring) synced event removes it there too.</P>
      <H2>Kroger / Mariano&apos;s Cart</H2>
      <P>Push your shopping list to your online Kroger / Mariano&apos;s cart. See the <strong>Kroger / Mariano&apos;s Cart</strong> help section.</P>
      <H2>Gmail Bus Tracking</H2>
      <P>Connect Gmail to read FirstView bus-arrival emails and power the Bus Tracker widget. See the <strong>Bus Tracking</strong> help section.</P>
      <H2>Recipe &amp; Meal Sync (Tandoor / Mealie)</H2>
      <P>Import recipes and sync meal plans with a Tandoor or Mealie server. A read-only token brings things in. A token that can write (in Tandoor, the <strong>read write</strong> scope) also sends recipe edits and meal-plan changes made in Prism back, after you review them. Each server says <strong>Reads only</strong> or <strong>Reads and writes</strong>. Start from the Add ▾ menu on the Recipes or Meals page.</P>
      <H2>OneDrive / Immich Photos</H2>
      <P>Sync photos from OneDrive folders or an Immich server. Configure in <Go>Settings &gt; Photos</Go>. Synced sources refresh automatically about every 30 minutes.</P>
      <H2>Weather</H2>
      <P>Works out of the box via <strong>Open-Meteo</strong>. No API key needed. Set your location by ZIP / postal code in <Go>Settings &gt; General</Go>. OpenWeatherMap is optional (set <code>WEATHER_PROVIDER=openweather</code> plus a key).</P>
      <H2>Home Assistant &amp; Voice API</H2>
      <P>Control Prism by voice via Home Assistant, Alexa skills, or Node-RED. See the <strong>Home Assistant &amp; Voice API</strong> help section.</P>
    </>
  );
}
