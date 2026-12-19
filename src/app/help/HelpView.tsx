'use client';

import { WhatsNewChangelogLink, WhatsNewList } from '@/components/layout/WhatsNew';
import { FeedbackCard } from '@/components/feedback/FeedbackCard';
import { useState, useMemo } from 'react';
import { HelpCircle, Search, ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { PageWrapper } from '@/components/layout';
import { SubpageHeader } from '@/components/layout';
import { useIsMobile } from '@/lib/hooks/useIsMobile';

type HelpSection = {
  id: string;
  title: string;
  desktopOnly?: boolean;
  content: React.ReactNode;
};

function useSections(isMobile: boolean): HelpSection[] {
  return useMemo(() => {
    const all: HelpSection[] = [
      { id: 'whats-new', title: "What's new", content: <WhatsNewHelp /> },
      { id: 'getting-started', title: 'Getting Started', content: <GettingStarted /> },
      { id: 'glance', title: 'Glance', content: <GlanceHelp /> },
      { id: 'getting-around', title: 'Getting Around', content: <GettingAroundHelp /> },
      { id: 'screens', title: 'Screens', content: <ScreensHelp /> },
      { id: 'roles', title: 'Roles & Permissions', content: <Roles /> },
      { id: 'dashboard', title: 'Dashboard Editor', desktopOnly: true, content: <DashboardHelp /> },
      { id: 'mobile-dashboard', title: 'Mobile Dashboard', content: <MobileDashboardHelp /> },
      { id: 'calendar', title: 'Calendar', content: <CalendarHelp isMobile={isMobile} /> },
      { id: 'tasks', title: 'Tasks', content: <TasksHelp /> },
      { id: 'chores', title: 'Chores', content: <ChoresHelp /> },
      { id: 'goals', title: 'Goals & Points', content: <GoalsHelp /> },
      { id: 'shopping', title: 'Shopping', content: <ShoppingHelp /> },
      { id: 'meals', title: 'Meals', content: <MealsHelp /> },
      { id: 'recipes', title: 'Recipes', content: <RecipesHelp /> },
      { id: 'messages', title: 'Messages', content: <MessagesHelp /> },
      { id: 'wishes', title: 'Wishes & Gift Ideas', content: <WishesHelp /> },
      { id: 'birthdays', title: 'Birthdays & Milestones', content: <BirthdaysHelp /> },
      { id: 'weekend', title: 'Weekend Ideas', content: <WeekendHelp /> },
      { id: 'travel', title: 'Travel Map', content: <TravelHelp /> },
      { id: 'maintenance', title: 'Maintenance', content: <MaintenanceHelp /> },
      { id: 'photos', title: 'Photos', desktopOnly: true, content: <PhotosHelp /> },
      { id: 'bus', title: 'Bus Tracking', content: <BusHelp /> },
      { id: 'away-mode', title: 'Away Mode', desktopOnly: true, content: <AwayModeHelp /> },
      { id: 'babysitter', title: 'Babysitter Mode', desktopOnly: true, content: <BabysitterHelp /> },
      { id: 'idle', title: 'Idle and night', desktopOnly: true, content: <IdleHelp /> },
      { id: 'input', title: 'Keyboard, Voice & Scanning', content: <InputHelp /> },
      { id: 'settings', title: 'Settings', content: <SettingsHelp /> },
      { id: 'integrations', title: 'Integrations', content: <IntegrationsHelp /> },
      { id: 'caldav', title: 'Apple iCloud (CalDAV)', content: <CalDAVHelp /> },
      { id: 'kroger', title: 'Kroger / Mariano’s Cart', content: <KrogerHelp /> },
      { id: 'voice', title: 'Home Assistant & Voice API', content: <VoiceApiHelp /> },
      { id: 'pwa', title: 'Install as App', content: <PwaHelp /> },
      { id: 'shortcuts', title: 'Keyboard Shortcuts', desktopOnly: true, content: <ShortcutsHelp /> },
      { id: 'troubleshooting', title: 'Troubleshooting', content: <TroubleshootingHelp /> },
    ];
    return isMobile ? all.filter(s => !s.desktopOnly) : all;
  }, [isMobile]);
}

export function HelpView() {
  const isMobile = useIsMobile();
  const sections = useSections(isMobile);
  const [search, setSearch] = useState('');
  const [activeSection, setActiveSection] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!search.trim()) return sections;
    const q = search.toLowerCase();
    return sections.filter(s =>
      s.title.toLowerCase().includes(q)
    );
  }, [sections, search]);

  // Two-level nav: section list → section detail
  if (activeSection) {
    const section = sections.find(s => s.id === activeSection);
    if (!section) return null;
    return (
      <PageWrapper>
        {/* A fixed height, so the box below scrolls: the page body does not (#843). */}
        <div className="h-page flex flex-col">
        <SubpageHeader
          icon={<HelpCircle className="h-5 w-5 text-primary" />}
          title={section.title}
          actions={
            <button
              onClick={() => setActiveSection(null)}
              className="text-sm text-primary hover:underline"
            >
              Back to Help
            </button>
          }
        />
        <div className="flex-1 min-h-0 overflow-auto p-4">
          <div className="max-w-3xl mx-auto prose prose-sm dark:prose-invert">
            {section.content}
          </div>
        </div>
        </div>
      </PageWrapper>
    );
  }

  return (
    <PageWrapper>
      <div className="h-page flex flex-col">
      <SubpageHeader
        icon={<HelpCircle className="h-5 w-5 text-primary" />}
        title="Help"
      />
      <div className="flex-1 min-h-0 overflow-auto p-4">
        <div className="max-w-3xl mx-auto space-y-4">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search help topics..."
              autoCapitalize="none"
              className="pl-9"
            />
          </div>

          {/* Section list */}
          <div className="space-y-1">
            {filtered.map(section => (
              <button
                key={section.id}
                onClick={() => setActiveSection(section.id)}
                className="w-full flex items-center justify-between p-3 rounded-lg border border-border bg-card/85 hover:bg-accent transition-colors text-left"
              >
                <span className="font-medium text-sm">{section.title}</span>
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="text-center text-muted-foreground py-8">No matching topics</p>
            )}
          </div>
        </div>
      </div>
      </div>
    </PageWrapper>
  );
}

/* ================================================================
   SECTION CONTENT COMPONENTS
   ================================================================ */

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-lg font-bold mt-6 mb-2">{children}</h2>
);
const H3 = ({ children }: { children: React.ReactNode }) => (
  <h3 className="text-base font-semibold mt-4 mb-1">{children}</h3>
);
const P = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm text-muted-foreground mb-2 leading-relaxed">{children}</p>
);
const Li = ({ children }: { children: React.ReactNode }) => (
  <li className="text-sm text-muted-foreground leading-relaxed">{children}</li>
);
const Ul = ({ children }: { children: React.ReactNode }) => (
  <ul className="list-disc pl-5 space-y-1 mb-3">{children}</ul>
);

/**
 * A direction to a control, written as the steps a person takes:
 * More &gt; Edit layout &gt; Screen. e2e/help-directions.spec.ts follows each
 * one and fails when a step is missing (#1423). `from` holds the steps a
 * sentence leaves out because it says them just before; `phone` marks a path
 * only a phone has; `outside` marks one in another app's menus.
 */
const Go = ({ children, from, phone, outside }: {
  children: React.ReactNode;
  from?: string;
  phone?: boolean;
  outside?: boolean;
}) => (
  <span data-help-go={outside ? 'outside' : phone ? 'phone' : 'wall'} data-help-go-from={from}>
    {children}
  </span>
);

function WhatsNewHelp() {
  return (
    <>
      <WhatsNewList />
      <P><WhatsNewChangelogLink /></P>
      {/* The open question (#1311), as at the foot of More. It hides itself when none is open. */}
      <FeedbackCard />
    </>
  );
}

function GettingStarted() {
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

function GlanceHelp() {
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

function GettingAroundHelp() {
  return (
    <>
      <P>The bar along the bottom of the screen holds your main pages. <strong>Home</strong> is the dashboard.</P>
      <Ul>
        <Li><strong>More</strong>, on the bar, opens everything else in three groups: <strong>This screen</strong> (Edit layout, Reload, Away mode, Babysitter mode and Idle now), <strong>Pages</strong> (the pages not on the bar), and <strong>Prism</strong> (Settings, Help, and Sign in). On a phone the groups are <strong>Pages</strong>, <strong>This phone</strong> (Cards, Reorder and Reload), <strong>Screens</strong> (Edit a screen, Away mode and Babysitter mode) and <strong>Prism</strong></Li>
        <Li><strong>Sign in</strong> is also at the end of the bar. Once someone is signed in, it shows their name; tap it to sign out</Li>
        <Li><strong>Choose the bar&apos;s pages</strong> in <Go>Settings &gt; Features</Go>: tick <strong>On the dock</strong> for up to five pages beside Home, and set their order under <strong>Dock order</strong> with the up and down arrows. The rest are in More</Li>
      </Ul>
      <H2>On a wall screen</H2>
      <P>On a dashboard, the screen&apos;s <strong>Auto-hide navigation</strong> decides how the bar behaves. It is in <Go>More &gt; Edit layout &gt; Screen</Go>, under <strong>Advanced</strong>. On, the bar is out of sight. A tap anywhere brings up a small <strong>Menu</strong> tab on the bottom edge, and that tap presses nothing else; a tap on the tab, or pulling it up, brings the bar up. The tab goes again after a few quiet seconds, the bar after ten. Off, it stays on screen and the dashboard ends above it. Every other page keeps the bar on screen.</P>
      <H2>On a phone</H2>
      <P>The bar holds five pages and More, and Sign in is in More. Swipe in from the left or right edge of the screen to go to the page before or after on the bar.</P>
      <P>A phone is not a screen, so from a phone you edit a screen, never the phone. <Go phone>More &gt; Edit a screen</Go>, under <strong>Screens</strong>, asks for a parent&apos;s PIN and opens a screen&apos;s editor: with one named screen, that screen; with two or more, <Go>Settings &gt; Screens</Go> to pick one; with none, the default dashboard. The editor shows the screen at its own size and says, under its title, which screen you are editing. A signed-in child has no Edit a screen.</P>
    </>
  );
}

/** The one precedence sentence (docs/MODEL.md). */
const PRECEDENCE = 'Someone using the screen sees the dashboard for that time. Idle, it shows its idle look, and at night its night look. Away covers the screen but keeps the night\'s darkness and Screen off. Sitter covers the screen and is never turned off.';

function ScreensHelp() {
  return (
    <>
      <P>A screen is a device with a name, such as Kitchen. A dashboard is a page of widgets, such as Main. The screen owns time and the dashboard owns content: the screen decides which dashboard it shows when, how it idles by day and at night, how much darker it goes at night, light or dark, and whether photos sit behind the dashboard. The dashboard holds its widgets, their arrangement, its text size and its photo frame arrangement, and has no sense of time.</P>
      <P>A screen is always in one of three states: <strong>In use</strong> while someone is using it, <strong>Idle</strong> once nobody has touched it for a while, and idle at <strong>Night</strong>. Two screens can show the same dashboard and each idles in its own way. Everything about a screen is set in its editor.</P>

      <H2>Naming a screen</H2>
      <P>On the device itself, open <Go>More &gt; Edit layout &gt; Screen &gt; <strong>Name this screen</strong></Go>, at the top of the tab on a device with no name, and type a name such as Hallway. <strong>Edit</strong> on <strong>Normally</strong> and <strong>Add a time</strong> ask for the name the same way. If it had a name before (after a browser reset, say), pick it under <strong>Or it is</strong> to take back its name and settings. Once it is named, the button is gone. A device nobody named shows the dashboard set in <Go>Settings &gt; Screens &gt; <strong>New and unnamed screens show</strong></Go>.</P>

      <H2><Go>Settings &gt; Screens</Go></H2>
      <P>Lists every named screen, whether it is online, and its sentence: the same one its Screen tab starts with, such as &quot;Hallway shows Main. Idle for 2 minutes, it becomes a photo frame. At night the photo frame is 50% darker.&quot; <strong>Rename</strong> and <strong>Remove</strong> are here. <strong>Edit</strong> opens that screen&apos;s editor, from the screen or from a phone, with a live picture of the screen. <strong>Done</strong> sends the changes, and a screen that is on shows them in a few seconds. To add a screen, open Prism on that device and choose <Go>More &gt; Edit layout &gt; Screen &gt; Name this screen</Go>.</P>
      <P>Below the list, <Go>Settings &gt; Screens &gt; <strong>New and unnamed screens show</strong></Go> picks the dashboard a device nobody named shows, with its idle look by day, at night, and how much darker at night. A screen named later starts with that idle and night look, then keeps its own. These save at once, like the rest of Settings.</P>

      <H2>Screen</H2>
      <P><Go>More &gt; Edit layout &gt; Screen</Go>, the first tab, is the screen&apos;s whole day. At the top, one sentence says what it does, for example &quot;Hallway shows Main. On school days it shows Bus board around bus time and stays awake for it. Idle for 2 minutes, it becomes a photo frame. At night the photo frame is 50% darker.&quot; It changes as you change the rows below, before you press Done.</P>
      <P>Under it, a strip shows today: night is shaded, each switch is a band in the colour of the swatch on its row, and a line marks now. The exact times are in the rows.</P>

      <H3>Shows</H3>
      <P><Go>More &gt; Edit layout &gt; Screen &gt; Shows</Go> lists what the screen shows, a row each. <strong>Edit</strong> on a row opens its choices.</P>
      <Ul>
        <Li><strong>Normally</strong>: the dashboard it shows outside its times. <strong>Same as new screens</strong> follows whatever <Go>Settings &gt; Screens</Go> sets for new and unnamed screens</Li>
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
        <Li><strong>It shows</strong>, <strong>By day</strong>: <strong>The dashboard, quieter</strong>, <strong>A photo frame</strong> or <strong>The night sky</strong></Li>
        <Li><strong>It shows</strong>, <strong>At night</strong>: <strong>Same as by day</strong>, one of the others, or <strong>Screen off</strong></Li>
        <Li><strong>Darker</strong> at night: Not darker, 25%, 50% or 75%</Li>
        <Li><strong>Arrange the photo frame</strong>, once a photo frame is chosen, opens its arrangement on the canvas</Li>
        <Li><strong>Advanced</strong>: when night is (dusk to dawn, moved earlier or later, or set times), and the photo frame&apos;s motion: the transition effect, how often it changes, how many widgets, drift, how often the photo changes, and <strong>Outlines on the photo frame</strong></Li>
      </Ul>
      <P>Night changes how the screen idles. To show a different dashboard in the evening, add a time under Shows. A screen that never idles has no night look, and says so.</P>
      <P>Idle and night belong to the screen, not to the dashboard it shows, so a switch to another dashboard does not change how the screen idles. A device with no name uses the household&apos;s starting day; a screen named on it keeps that day. On a new install that is the dashboard, quieter, from dusk to dawn, 50% darker at night.</P>
      <P>{PRECEDENCE}</P>

      <H3>This screen</H3>
      <Ul>
        <Li><strong>Screen</strong>: every named screen, set to the one being edited. Pick another to edit it instead. With changes not saved, the editor asks first. The pencil beside it renames the screen: type the name and press Enter (Esc keeps the old one)</Li>
        <Li><strong>Light or dark</strong>, <strong>Photos behind the dashboard</strong> and <strong>New photo every</strong></Li>
        <Li><strong>Advanced</strong>: <strong>Orientation</strong>, <strong>Performance</strong>, <strong>On-screen keyboard</strong>, <strong>Auto-hide navigation</strong>, <strong>Sign out after</strong> and <strong>Notices</strong>, small cards at the side of the screen when something is close</Li>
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

function Roles() {
  return (
    <>
      <P>Prism has two roles: <strong>Parent</strong> and <strong>Child</strong>.</P>
      <H3>Parents can:</H3>
      <Ul>
        <Li>Manage settings, family members, and integrations</Li>
        <Li>Approve chore completions and reset achieved goals</Li>
        <Li>Edit dashboard layouts</Li>
        <Li>Exit Away Mode and Babysitter Mode</Li>
        <Li>Delete any message</Li>
      </Ul>
      <H3>Children can:</H3>
      <Ul>
        <Li>View the dashboard and all pages</Li>
        <Li>Mark chores complete (pending parent approval)</Li>
        <Li>Add tasks, messages, and wish list items</Li>
        <Li>Post and edit their own messages</Li>
      </Ul>
      <H3>Ticking without a PIN</H3>
      <P><Go>Settings &gt; Security &gt; <strong>Require the PIN for every change</strong></Go>. When it is off, a named screen (or a trusted device) can tick chores, tasks and shopping items, and add to the shopping list, in one tap, with an Undo. Approving, points, editing, deleting and settings still need a parent. When it is on, each of these asks for a PIN. A new install starts with it off.</P>
      <P><Go>Settings &gt; Security &gt; <strong>Trusted screens</strong></Go> lists every screen marked trusted. <strong>Remove</strong> takes one off the list, and that screen asks for a sign-in again at once; the others keep working. Changes in Settings that decide who can do what need a parent PIN entered in the last ten minutes, whatever device sends them.</P>
    </>
  );
}

function DashboardHelp() {
  return (
    <>
      <P>A dashboard of your own places widgets on a 48-column grid. Glance, the built-in front page, places its parts itself (see the Glance help section).</P>

      <H2>Available Widgets</H2>
      <P>Clock, Weather, Calendar, Tasks, Chores, Shopping, Meals, Messages, Photos, Points/Goals, Birthdays, Countdown, Wishes, and Bus Tracker.</P>
      <H2>Countdown</H2>
      <P>The Countdown widget shows one big number: the days until a date (&quot;12 days until Vacation&quot;) or, once the date has passed, the days since it (&quot;3 days since the last haircut&quot;). On the day it says <strong>Today!</strong>. Days are counted in the household time zone and turn over at midnight.</P>
      <P>Add it in <Go>More &gt; Edit layout &gt; Widgets</Go>, then pick it to set it up under <strong>Counts to</strong>: a <strong>Label</strong>, and a <strong>Date</strong> with an optional <strong>Time</strong>, or <strong>From a calendar event</strong> to take the date from an upcoming event, which it then follows if the event moves. With <strong>Show hours under a day</strong> on and a time set, the last day counts down in hours and minutes. On a phone it is a card like the others, shown or hidden in <Go phone>More &gt; This phone &gt; <strong>Cards</strong></Go>.</P>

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

function MobileDashboardHelp() {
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

function CalendarHelp({ isMobile }: { isMobile: boolean }) {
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
      <P>Tap any event to open it. The sheet has <strong>Edit</strong> and <strong>Delete</strong>, and <strong>Copy</strong>, which opens a new event filled in from this one (title, place, notes, calendar, times, reminder and repeat) so you only change the date or time. It also has <strong>Hide in Prism</strong>, which hides the event here but leaves it in its calendar; for a repeating event, choose <strong>This event</strong> or <strong>Every event in the series</strong>. Hiding takes a parent&apos;s PIN. Manage calendars lists hidden events under <strong>Hidden events</strong>, to unhide them.</P>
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
          <P>Agenda, Day, List, Schedule, 2 Weeks, Month, and 3 Months. Pick one from the view picker in the header. The <strong>View</strong> menu has <strong>Grid lines</strong> (on unless you turn it off: the lines between days and hours in every view, and in Agenda the line beside each day), <strong>Notes column</strong>, <strong>Merge calendars</strong> and <strong>Reset to defaults</strong>.</P>

          <H2>Calendar Notes</H2>
          <P>Turn on <strong>Notes column</strong> in the View menu to show a notes panel alongside Day or List views. Notes are day-tied, shared across the family, and support formatting shortcuts: Ctrl+B bold, Ctrl+I italic, Ctrl+U underline, Ctrl+Shift+S strikethrough, Ctrl+Shift+L bullet list. Type &quot;- &quot; at the start of a line to auto-convert to a bullet.</P>

          <H2>Hidden Hours</H2>
          <P>Hide a time range from day and week views (e.g., midnight to 6 AM). The remaining hours auto-resize to fill the available space. Set the range in <strong>Manage calendars</strong> (Calendar Hours), and toggle visibility with the clock button in calendar views.</P>
        </>
      )}

      <H2>Navigation</H2>
      <P>Use Previous/Next arrows or swipe left/right on touch devices. Tap &quot;Today&quot; to jump back to the current date.</P>
    </>
  );
}

function TasksHelp() {
  return (
    <>
      <P>Create and manage to-do items with optional assignment, due dates, priorities, and categories.</P>
      <Ul>
        <Li><strong>Add</strong> via the &quot;Add Task&quot; button or inline text input</Li>
        <Li><strong>Complete</strong> by tapping anywhere on a task</Li>
        <Li><strong>Edit</strong> with the gear icon on a task</Li>
        <Li><strong>Repeat</strong>: in a task&apos;s window, choose Daily, Weekly, Monthly, Yearly or <strong>Custom…</strong> (every so many days, weeks or months). Ticking a repeating task adds the next one, due on its next date, and unticking takes it back</Li>
        <Li><strong>Delete</strong> with the trash icon on a task, or from its edit window (parents only)</Li>
        <Li><strong>Filter</strong> by person, priority, or list</Li>
        <Li><strong>Group by Person</strong> to see tasks organized by family member</Li>
        <Li><strong>Sync</strong> with Microsoft To Do or Google Tasks (configure per-list in <Go>Settings &gt; Integrations</Go>)</Li>
        <Li><strong>Subtasks</strong>: Google Tasks subtasks and Microsoft To Do steps come in indented under their task, and ticking one in either place ticks it in the other</Li>
      </Ul>
      <H2>On the dashboard</H2>
      <P>
        The Tasks widget shows overdue tasks first, then the rest by priority (high,
        medium, low) and then by due date, with undated tasks last. If more tasks are
        open than fit, the footer counts the rest, so an overdue task is never among them
        while there is room for it.
      </P>
      <H2>Removed tasks are held for review</H2>
      <P>
        If a task disappears from the app you sync with, Prism keeps it and shows a
        <strong> Review</strong> button on the Tasks page. A parent chooses to delete it
        or keep it as a local task. If a lot vanish at once, which looks like a connection
        problem rather than someone tidying up, nothing is flagged and the sync says why,
        so a bad connection cannot quietly empty your list.
      </P>
      <P>
        Deleting a task in Prism also removes it from the app it syncs with. Your view
        settings (grouping, sorting and show-completed) are remembered between visits.
      </P>
    </>
  );
}

function ChoresHelp() {
  return (
    <>
      <P>Family chores with an approval workflow and point system.</P>
      <H2>What to Do</H2>
      <P>The Chores page opens on what to do: <strong>Due today</strong> (late ones and those with no due date included), <strong>Tomorrow</strong> and <strong>Later this week</strong>, each with the person&apos;s dot. Tap a chore to tick it; it leaves the list, and the toast has <strong>Undo</strong>. A chore waiting for a parent shows on one line with <strong>Approve</strong>.</P>
      <H2>Postpone or Skip</H2>
      <P>The <strong>&hellip;</strong> at the end of a chore&apos;s row has <strong>Postpone a day</strong> and <strong>Postpone a week</strong>: the chore moves to that day and says <strong>Postponed</strong>. It keeps its usual repeat, so the round after it is due on its normal day. <strong>Skip this round</strong> asks for a parent&apos;s PIN and lets this round go: no points, and the next round comes on its normal day. History lists each postpone and skip with who did it.</P>
      <P>In the Chores widget on a dashboard, a chore ticked today moves to the end as one slim, quieter line, so the open ones stand out. When every chore is done, the widget says <strong>All done today</strong>. To take a tick back, use the Chores page, which keeps full rows.</P>
      <P>Setting chores up is under <strong>Manage</strong>: every chore with its switch, points and category, the filters, and Group by Person. <strong>Done</strong> goes back to the list.</P>
      <H2>How It Works</H2>
      <Ul>
        <Li>A parent creates a chore with a frequency and point value</Li>
        <Li>For a chore that is not daily, weekly or monthly, pick <strong>Custom</strong> and fill in <strong>Repeat every</strong> with the number of days, such as every 10 days</Li>
        <Li>A child marks it complete. It enters &quot;Pending Approval&quot;</Li>
        <Li>A parent approves. Points are awarded and the next due date advances</Li>
        <Li>If a parent completes it, it&apos;s auto-approved</Li>
      </Ul>
      <H2>Categories</H2>
      <P>A chore&apos;s category sets the emoji on its row and in the Category filter. Parents can change them under <Go>Chores &gt; the header menu &gt; Manage categories</Go>: tap an emoji to pick another, for the built-in categories too, add a category with a name and an emoji, rename one you added, or delete it. Deleting a category moves its chores to Other.</P>
      <H2>Chores for Pets</H2>
      <P>Add pets in <Go>Settings &gt; Family Members</Go>, under Pets. A chore or reminder can then be <strong>For</strong> a pet: a person does it, and the pet is who it is for. A daily chore can be done up to four times a day (<strong>Times a day</strong>), for feeding morning and evening. <strong>Pets, done today</strong> on the Chores page shows who did each one and when.</P>
      <H2>Reset Day</H2>
      <P>Each chore can have a custom reset day. For weekly chores, choose which day of the week (Sun-Sat). Set this in the Add/Edit Chore modal.</P>
    </>
  );
}

function GoalsHelp() {
  return (
    <>
      <P>Set goals that children work toward by earning points from chore completions.</P>
      <H2>How Points Work</H2>
      <P>Points are earned from approved chores. The waterfall system allocates points in priority order: highest priority goals fill first, overflow goes to the next goal.</P>
      <H2>Recurring vs One-Time</H2>
      <Ul>
        <Li><strong>Recurring</strong> goals reset each period (weekly, monthly, yearly)</Li>
        <Li><strong>One-time</strong> goals accumulate until achieved, then a parent taps <strong>Reset</strong> on the goal to start it over</Li>
      </Ul>
      <H2>Celebrations</H2>
      <P>When a goal is fully achieved, a seasonal celebration animation plays, themed to the nearest holiday (St. Patrick&apos;s, Easter, July 4th, Halloween, Thanksgiving, Christmas, etc.).</P>
    </>
  );
}

function ShoppingHelp() {
  return (
    <>
      <P>Manage multiple shopping lists, sorted by category.</P>
      <Ul>
        <Li><strong>Multiple lists</strong>: Groceries, Hardware, General, etc.</Li>
        <Li><strong>Categories</strong>: Produce, Dairy, Bakery, Meat, etc. Adding an item asks which category it goes in</Li>
        <Li><strong>Cross off</strong>: Tap anywhere on an item. Crossed-off items fold into <strong>Checked off</strong>; tap one there to put it back</Li>
        <Li><strong>Edit / Delete</strong>: The pencil at the end of a row edits the item, and <strong>Delete</strong> is inside</Li>
        <Li><strong>Manage</strong>: The categories, one row each in your order. Drag a row to match your store layout (press and hold on a touchscreen), change its emoji or name, choose whether this list shows it, or remove it. <strong>Add category</strong> is at the foot</Li>
        <Li><strong>Scan barcodes</strong>: Add items with a USB scanner or the camera scanner on the Shopping page</Li>
        <Li><strong>Send to Kroger</strong>: Push unchecked items to your Kroger / Mariano&apos;s online cart (see the Kroger help section)</Li>
        <Li><strong>Shopping mode</strong>: Tap the expand icon for a full-screen, in-store view with your progress through the list</Li>
        <Li><strong>On a phone</strong>, Scan Barcode, Send to Kroger and Shopping mode are in the page&apos;s menu (…)</Li>
        <Li><strong>Sync</strong> with Microsoft To Do (configure per-list in <Go>Settings &gt; Integrations</Go>)</Li>
      </Ul>
    </>
  );
}

function MealsHelp() {
  return (
    <>
      <P>Weekly meal planner with optional recipe integration.</P>
      <Ul>
        <Li><strong>Plan meals</strong> per day: a name is all you need; optionally link a recipe from your library</Li>
        <Li><strong>One meal on several days</strong>: when adding a meal, tap more than one day under <strong>Days</strong> (leftovers on Tuesday, Wednesday and Thursday), and it goes on each</Li>
        <Li><strong>Repeating meals</strong>: when adding a meal, choose <strong>Repeat</strong> (Daily, Weekly, Every weekday, Monthly, Yearly or Custom), such as pizza every Friday. Each meal it makes can be cooked, edited or moved on its own. Deleting one asks whether to delete <strong>This meal</strong> or <strong>This and later ones</strong>, which stops the repeat</Li>
        <Li><strong>Multiple meal types</strong>: Breakfast, Lunch, Dinner, Snack, with an optional time of day</Li>
        <Li><strong>Drag meals between days</strong> to reschedule (touch supported)</Li>
        <Li><strong>Mark as cooked</strong> to track what&apos;s been prepared</Li>
        <Li>Days follow your <strong>Week Starts On</strong> setting (<Go>Settings &gt; General</Go>)</Li>
        <Li>On a dashboard, a Meals widget too small for the whole week opens at the next meal: the next one today not yet eaten, or the first meal of the next day that has one. Meals that are over are greyed and sit above it; scroll up to see them. A meal is over an hour after its time (the time set on it, or else breakfast 7am, lunch 12pm, snack 3pm, dinner 6pm). As the day goes on the list follows; after you scroll it, it goes back about 30 seconds after you stop. The Meals page still shows the whole week.</Li>
        <Li><strong>Sync a meal plan</strong> with Tandoor or Mealie from the <strong>Add ▾</strong> menu (on a phone, the <strong>…</strong> menu). The review lists what changed there and, with a token that can write, the changes made in Prism to send back</Li>
      </Ul>
    </>
  );
}

function MessagesHelp() {
  return (
    <>
      <P>Family message board for shared updates.</P>
      <Ul>
        <Li><strong>Post</strong> messages attributed to whoever is logged in</Li>
        <Li><strong>Pin</strong> important messages to the top</Li>
        <Li><strong>Set expiration</strong> for temporary notices (12h to 7 days)</Li>
        <Li><strong>Edit</strong>: Click the pencil icon, Ctrl+Enter to save</Li>
        <Li><strong>Delete</strong>: Authors can delete their own; parents can delete any</Li>
      </Ul>
    </>
  );
}

function BirthdaysHelp() {
  return (
    <>
      <H2>Where birthdays come from</H2>
      <P>You don&apos;t enter birthdays into Prism. It reads them from the calendars and contacts you already keep, so they stay correct in one place.</P>
      <Ul>
        <Li><strong>Your calendars</strong>: any all-day event with &quot;birthday&quot; or &quot;anniversary&quot; in the title, on any connected calendar (Google, iCloud/CalDAV, iCal subscription, or a local Prism calendar)</Li>
        <Li><strong>Your contacts</strong>: the birthday field on iCloud/CardDAV contacts. Tick &quot;contact birthdays&quot; when connecting iCloud; this is how iPhone birthdays arrive</Li>
        <Li><strong>Google Contacts</strong>: Google&apos;s own generated birthday calendar</Li>
      </Ul>
      <H2>Adding one Prism can&apos;t find</H2>
      <P>Put it on a calendar and Prism picks it up on the next sync. Your own local Prism calendar works fine for this.</P>
      <Ul>
        <Li>Make it an <strong>all-day</strong> event. A timed event is treated as something happening near a birthday, not the birthday itself</Li>
        <Li>Put the person&apos;s name and the word <strong>birthday</strong> in the title: <em>Grandma&apos;s Birthday</em></Li>
        <Li>Add the year in brackets to show their age: <em>Grandma&apos;s Birthday (1948)</em>. Without a year you still get the date, just no age</Li>
      </Ul>
      <H2>Anniversaries and milestones</H2>
      <P>Anniversaries work the same way: include the word <strong>anniversary</strong> in the title.</P>
      <P>Milestones have no obvious keyword, so Prism looks for the shape instead: an all-day event that <strong>repeats every year</strong> and carries a <strong>year</strong> in the title, like <em>Ana and Ben (2005)</em>.</P>
      <P>If you keep a calendar where <em>everything</em> is a life event, open <strong>Manage calendars</strong> and turn on <strong>&quot;Treat every all-day event here as a birthday or milestone&quot;</strong>. Then titles need no keyword at all.</P>
      <H2>Removing one</H2>
      <P>Tap a row in the Birthdays widget to remove it; it takes a parent&apos;s PIN. A birthday removed in Prism stays removed: it won&apos;t reappear on the next sync, even though the calendar event still exists. Delete the calendar event too if you want it gone everywhere.</P>
      <P>To bring one back, open <strong>Manage calendars</strong>: <strong>Birthdays &amp; milestones</strong> lists the removed ones, each with Restore.</P>
      <H2>What Prism ignores</H2>
      <P>Read-only calendars you subscribe to (school terms, public holidays) are skipped, so things like &quot;No School: Martin Luther King&apos;s Birthday&quot; don&apos;t become family birthdays. Titles such as &quot;birthday party&quot; or &quot;prep for Sam&apos;s birthday&quot; are ignored too, since they describe something happening near a birthday rather than the day itself.</P>
    </>
  );
}

function WishesHelp() {
  return (
    <>
      <H2>Wish Lists</H2>
      <P>Each family member has their own wish list. Others can secretly mark items as purchased. The owner doesn&apos;t see who bought what.</P>
      <Ul>
        <Li><strong>Add</strong> items with name, link, and notes</Li>
        <Li><strong>Claim</strong>: Mark as purchased (secret from the owner)</Li>
        <Li><strong>Cross off</strong>: Owner can cross off items they got themselves</Li>
        <Li><strong>Sync</strong> with Microsoft To Do per member (Settings)</Li>
      </Ul>
      <P>Both tabs open as one combined list. Set <strong>Group</strong> to <strong>Person</strong> for side-by-side columns, one per family member. The header menu has <strong>Hide completed</strong> (Wishes) or <strong>Hide purchased</strong> (Gift Ideas).</P>
      <H2>Gift Ideas</H2>
      <P>Private per-user gift idea tracking. Switch to the &quot;Gift Ideas&quot; tab on the Wishes page.</P>
      <Ul>
        <Li>Set <strong>Group</strong> to <strong>Person</strong> to see a column for each family member (except yourself)</Li>
        <Li>Add ideas with name, link, price, and notes</Li>
        <Li>Mark as purchased when you buy them</Li>
        <Li><strong>Privacy</strong>: Only you can see your ideas. They are never visible to the recipient or other family members</Li>
      </Ul>
    </>
  );
}

function PhotosHelp() {
  return (
    <>
      <P>Photo gallery with local uploads plus OneDrive and Immich sync.</P>
      <Ul>
        <Li><strong>Gallery</strong>: Browse all photos with lightbox view; filter to <strong>Favorites</strong></Li>
        <Li><strong>Slideshow</strong>: the photos behind the dashboard, in the photo frame and in Away mode. Each photo fades into the next with a slow Ken Burns zoom</Li>
        <Li><strong>Sources</strong>: Local uploads, OneDrive, or Immich. Synced sources refresh automatically about every 30 minutes</Li>
        <Li><strong>Tag for:</strong> In the lightbox, toggle where each photo may appear: <strong>Wallpaper</strong>, <strong>Gallery</strong> and <strong>Photo frame</strong></Li>
        <Li><strong>Bulk select</strong> (desktop): Select many photos to show in / remove from Prism at once</Li>
        <Li><strong>Below-HD indicator</strong>: A resolution dot flags low-resolution photos so you can filter them out of wallpapers</Li>
      </Ul>
      <P>Manage sources in <Go>Settings &gt; Photos</Go>. <Go>Settings &gt; Photos &gt; <strong>Pinned Photos</strong></Go> shows one photo in place of the slideshow, behind the dashboard (<strong>Dashboard Wallpaper</strong>) or in the photo frame (<strong>Photo frame</strong>), on the screen where you pin it.</P>
      <P><Go>Settings &gt; Photos &gt; Captions and On this day</Go> has <strong>Show when photos were taken</strong> (a short line in a free corner), <strong>Show where photos were taken</strong>, and <strong>On this day</strong>, which shows photos from earlier years on this date more often. They apply on every screen, behind the dashboard and in the photo frame.</P>
    </>
  );
}

function AwayModeHelp() {
  return (
    <>
      <P>Privacy overlay for when the dashboard is unattended. Shows a photo slideshow with clock and weather.</P>
      <Ul>
        <Li><strong>Activate</strong>: <Go>More &gt; This screen &gt; <strong>Away mode</strong></Go> (on a phone, <Go phone>More &gt; Screens &gt; <strong>Away mode</strong></Go>)</Li>
        <Li><strong>Auto-activate</strong>: The <strong>Away mode</strong> card in <Go>Settings &gt; Appearance</Go> sets how long nobody touches a screen before it turns on, for every screen</Li>
        <Li><strong>Exit</strong>: Tap anywhere, then enter a parent PIN</Li>
      </Ul>
    </>
  );
}

function BabysitterHelp() {
  return (
    <>
      <P>Caregiver information overlay showing emergency contacts, house info, child details, and house rules.</P>
      <Ul>
        <Li><strong>Activate</strong>: <Go>More &gt; This screen &gt; <strong>Babysitter mode</strong></Go> (on a phone, <Go phone>More &gt; Screens &gt; <strong>Babysitter mode</strong></Go>)</Li>
        <Li><strong>Exit</strong>: Tap anywhere, then enter a parent PIN</Li>
        <Li><strong>Configure</strong>: <Go>Settings &gt; Babysitter Info</Go></Li>
        <Li>Also available at <strong>/babysitter</strong> without login</Li>
      </Ul>
    </>
  );
}

function IdleHelp() {
  return (
    <>
      <P>When nobody touches a screen for a while, it goes idle. What it shows idle and at night is the screen&apos;s own, whichever dashboard is up, set in <Go>More &gt; Edit layout &gt; Screen &gt; When idle</Go>. <Go>More &gt; This screen &gt; <strong>Idle now</strong></Go> makes it go idle at once. A touch, a key or the mouse brings it back to in use, with no PIN.</P>
      <Ul>
        <Li><strong>Idle after</strong>: how long the screen waits: 30 sec, 1 min, 2 min (the default), 10 min, 1 hour, or Never</Li>
        <Li><strong>By day</strong>: The dashboard, quieter, A photo frame, or <strong>The night sky</strong> (the stars, Milky Way and moon as they are outside now, naming one constellation at a time)</Li>
        <Li><strong>At night</strong>: Same as by day, one of the others or Screen off, and <strong>Darker</strong> by 25%, 50% or 75%. Night runs from dusk to dawn or at set times, chosen in <Go>More &gt; Edit layout &gt; Screen &gt; When idle &gt; Advanced</Go></Li>
        <Li><strong>Motion and photo rotation</strong>: <Go>More &gt; Edit layout &gt; Screen &gt; When idle &gt; Advanced</Go> has the transition effect and how often the photo changes</Li>
        <Li><strong>Arranging the photo frame</strong>: <Go>More &gt; Edit layout &gt; Screen &gt; When idle &gt; <strong>Arrange the photo frame</strong></Go>, or <strong>Idle</strong> over the editor&apos;s canvas (and <strong>Night</strong> for the night), then Widgets. The arrangement is saved with the dashboard, so a change made on another device reaches the screen within a minute, without a reload</Li>
        <Li><strong>Aurora</strong>: <Go>Settings &gt; Appearance &gt; <strong>Night sky</strong></Go> can say when aurora may be visible, on every screen</Li>
      </Ul>
      <P>A phone never idles. An app installed on a wall screen (added to its home screen) goes idle only once it has a name: <Go>More &gt; Edit layout &gt; Screen &gt; Shows &gt; <strong>Normally</strong> &gt; <strong>Edit</strong></Go> asks for one.</P>
    </>
  );
}

function SettingsHelp() {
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
        <Li><strong>Sign out after</strong>: how long it stays signed in untouched</Li>
        <Li><strong>Notices</strong>: small cards at the side of the screen when something is close</Li>
      </Ul>
      <H3>Photos</H3>
      <P>Add photo sources (OneDrive, Immich), pick sync folders, pin one photo behind the dashboard or in the photo frame (Pinned Photos), and turn on photo captions and <strong>On this day</strong> (Captions and On this day).</P>
      <H3>Bus Tracking</H3>
      <P>Connect Gmail and discover bus routes for the Bus Tracker widget, and set each route&apos;s <strong>Minutes to walk to the stop</strong> (see the Bus Tracking help section).</P>
      <H3>Input</H3>
      <P>The household&apos;s on-screen keyboard (<strong>Enable on-screen keyboard</strong>), voice-to-text, and USB / camera barcode scanning options. Each screen can override the keyboard in <Go>More &gt; Edit layout &gt; Screen &gt; Advanced</Go>.</P>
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

function IntegrationsHelp() {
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

function PwaHelp() {
  return (
    <>
      <P>Install Prism as an app on your device for quick access without opening a browser.</P>
      <H3>iOS (Safari)</H3>
      <P>Open Prism in <Go outside>Safari &gt; tap</Go> <Go outside><strong>Share</strong> &gt; <strong>Add to Home Screen</strong> &gt; <strong>Add</strong></Go>.</P>
      <H3>Android (Chrome)</H3>
      <P>Open in <Go outside>Chrome &gt; tap</Go> <Go outside><strong>Menu</strong> &gt; <strong>Install app</strong></Go>.</P>
      <H3>Desktop (Chrome/Edge)</H3>
      <P>Click the <strong>install icon</strong> in the address bar.</P>
    </>
  );
}

function ShortcutsHelp() {
  return (
    <>
      <div className="space-y-2">
        {[
          ['0-9', 'PIN pad', 'Enter digit'],
          ['a-z', 'PIN pad', 'Enter a letter of an alphanumeric PIN'],
          ['Backspace', 'PIN pad', 'Delete last digit'],
          ['Escape', 'Modals', 'Close'],
          ['Ctrl+Enter', 'Message edit', 'Save'],
          ['Ctrl+B', 'Calendar notes', 'Bold'],
          ['Ctrl+I', 'Calendar notes', 'Italic'],
          ['Ctrl+U', 'Calendar notes', 'Underline'],
          ['Ctrl+Shift+S', 'Calendar notes', 'Strikethrough'],
          ['Ctrl+Shift+L', 'Calendar notes', 'Bullet list'],
          ['Ctrl+Shift+M', 'Layout editor', 'Hide the editor and see the layout as it will appear'],
          ['Delete', 'Layout editor', 'Remove the selected widget'],
          ['Backspace', 'Layout editor', 'Remove the selected widget'],
          ['Arrow keys', 'Layout editor', 'Move the selected widget, or resize it in resize mode'],
        ].map(([key, where, action]) => (
          <div key={`${key} ${where}`} className="flex items-center gap-3 text-sm">
            <kbd className="px-2 py-0.5 rounded bg-muted border border-border text-xs font-mono shrink-0 min-w-[100px] text-center">{key}</kbd>
            <span className="text-muted-foreground shrink-0 w-28">{where}</span>
            <span>{action}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function TroubleshootingHelp() {
  return (
    <>
      <H3>Forgot PIN</H3>
      <P>Ask a parent to reset it in <Go>Settings &gt; Security &gt; Member PINs</Go>.</P>
      <H3>Calendar events not showing</H3>
      <P>Open the Calendar page and choose <strong>Manage calendars</strong> in the View menu. Is the calendar enabled? Tap &quot;Sync Now&quot; to force a refresh. Verify the Google / Microsoft / Apple connection is active in <Go>Settings &gt; Integrations</Go>.</P>
      <H3>Tasks/Shopping not syncing</H3>
      <P>Verify Microsoft (or Google) is connected in <Go>Settings &gt; Integrations</Go>. Check that sync is enabled on the list. Tap &quot;Sync All&quot; to force a refresh.</P>
      <H3>Widget not loading</H3>
      <P>Refresh the page. Turn the widget off and on in <Go>More &gt; Edit layout &gt; Widgets</Go>. Clear browser cache if stuck.</P>
    </>
  );
}

function RecipesHelp() {
  return (
    <>
      <P>A recipe library you can scale, shop from, and drop onto the meal planner.</P>
      <H2>Adding Recipes</H2>
      <P>Start from the <strong>Add ▾</strong> menu (on a phone, the <strong>…</strong> menu; the round button adds one by hand).</P>
      <Ul>
        <Li><strong>Import from URL</strong>: Paste a recipe web address and Prism pulls in the details</Li>
        <Li><strong>Import from Paprika</strong>: Upload a Paprika export file</Li>
        <Li><strong>Paste recipe text</strong>: Paste raw recipe text and Prism structures it</Li>
        <Li><strong>Create manually</strong>: Fill in the form, including an optional photo</Li>
        <Li><strong>Sync from Tandoor / Mealie</strong>: Connect a server with an API token; the review screen pre-selects adds and updates while removals are opt-in, and re-syncing is safe to repeat</Li>
        <Li><strong>Sending edits back</strong>: With a token that can write, edits made in Prism to a synced recipe (name, description, servings, times, ingredients and steps) are offered in the review to send back. Each server says <strong>Reads only</strong> or <strong>Reads and writes</strong></Li>
      </Ul>
      <H2>Using a Recipe</H2>
      <Ul>
        <Li><strong>Scale servings</strong>: Use the servings stepper or the quick multiplier buttons (½×, 1×, 2×…); ingredient amounts rescale automatically</Li>
        <Li><strong>Add to shopping list</strong>: Send the (scaled) ingredients straight to a shopping list</Li>
        <Li><strong>Add to Meal Plan</strong>: Pick a day on the two-week mini-calendar and a meal type (defaults to Dinner) to place it on the planner</Li>
        <Li><strong>Favorite</strong> and search across name, description, cuisine, and category; filter by cuisine or category</Li>
      </Ul>
    </>
  );
}

function WeekendHelp() {
  return (
    <>
      <P>A shared board of places and activities to try together on weekends.</P>
      <Ul>
        <Li><strong>Want to Try / Been There</strong>: Switch between the two status tabs; add places with the Add Place button</Li>
        <Li><strong>Favorites</strong>: Star places and filter to just your favorites</Li>
        <Li><strong>Tags</strong>: Pick from a fixed preset list (Outdoor, Nature, Hike, Food, Museum, Park, Playground…); the board groups places by tag, and you can filter by one or more tags</Li>
        <Li><strong>Mark as Visited</strong>: One tap bumps the visit count (shown as pips) and records the last-visited date, moving the place to Been There</Li>
      </Ul>
    </>
  );
}

function TravelHelp() {
  return (
    <>
      <P>A 3D globe and list of places your family has been or wants to go.</P>
      <Ul>
        <Li><strong>Globe &amp; Places tabs</strong>: Spin the globe to see your pins, or switch to the Places list. A dark-mode toggle restyles the globe</Li>
        <Li><strong>Pins</strong>: Add locations, trip stops, or national parks; each pin is either <strong>Want to Go</strong> or <strong>Been There</strong> and can hold photos</Li>
        <Li><strong>Search</strong>: Type a place name to look it up and drop a pin at the right spot</Li>
        <Li><strong>Trips</strong>: Group multiple stops into a trip</Li>
      </Ul>
      <P>For satellite-quality globe imagery you can add a Mapbox token in Settings; the globe still works without one.</P>
    </>
  );
}

function MaintenanceHelp() {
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

function BusHelp() {
  return (
    <>
      <P>Track school-bus arrival times from FirstView email alerts and show them on the dashboard.</P>
      <Ul>
        <Li><strong>Connect Gmail</strong>: In <Go>Settings &gt; Bus Tracking</Go>, connect the Gmail account that receives FirstView emails (optionally set a Gmail label to narrow the search)</Li>
        <Li><strong>Discover routes</strong>: Prism scans for FirstView emails and creates the routes it finds, each with its stop</Li>
        <Li><strong>Bus Tracker widget</strong>: Add the Bus Tracker widget to a dashboard to see predicted arrival times</Li>
        <Li><strong>When to leave</strong>: Give a route its <strong>Minutes to walk to the stop</strong> in <Go>Settings &gt; Bus Tracking</Go>, and the Now &amp; Next widget adds a <strong>Leave</strong> line with how long until you should go (&quot;in 5 min&quot;, or &quot;now&quot;)</Li>
      </Ul>
      <H2>Live Map</H2>
      <P>With a live position provider set up (a small program you run that posts the bus&apos;s position to Prism), the widget turns into a map while a trip runs: the route driven so far as a solid line, the road still to come as a dashed one, each stop with its actual or projected time, and the bus as a dot pointing the way it is heading. A card over the map shows the arrival time at your stop, how today compares with when the bus usually comes (never with the timetable, once it has a few recent trips), and how many stops are done. Before the first stop, it counts down to the earliest the bus has reached your stop lately and says &quot;Earliest it has come lately&quot;, so the bus does not come before the time shown. A small widget shows the card alone.</P>
      <Ul>
        <Li><strong>On a phone</strong>: While the bus is moving, the Bus Tracker card on a dashboard of cards shows a small map with the bus under its arrival line. Tap the card, or the Bus tile, to open the full map. Before the trip starts and once it is done, the card shows the arrival line alone</Li>
        <Li><strong>Camera and map style</strong>: In <Go>Settings &gt; Bus Tracking &gt; Live Tracking</Go>, choose whether the map follows the bus or shows the whole route</Li>
        <Li><strong>Trip history</strong>: Each finished trip is kept as a one-line summary; set how long history is kept under <strong>Keep history</strong></Li>
        <Li><strong>Arrival time accuracy</strong>: Shows how far off the predicted arrival time typically was at 20, 15, 10, 5 and 2 minutes out</Li>
      </Ul>
    </>
  );
}

function InputHelp() {
  return (
    <>
      <P>Kiosk-friendly input options for touchscreens and shared displays. Configure these in <Go>Settings &gt; Input</Go>. Each screen can turn the on-screen keyboard on or off for itself in <Go>More &gt; Edit layout &gt; Screen &gt; Advanced</Go> (<strong>On-screen keyboard</strong>: Use household setting, Always or Never).</P>
      <Ul>
        <Li><strong>On-screen keyboard</strong>: A touch keyboard appears automatically when you tap a text field</Li>
        <Li><strong>Voice-to-text</strong>: Tap the mic key on the keyboard to dictate instead of typing. It needs an https:// address and a browser with a speech service, such as Google Chrome; speech is sent to the browser maker to be turned into text. A wall display on an http:// address can be set up as described in the https guide, under <strong>Voice typing on a wall display</strong></Li>
        <Li><strong>Barcode scanning</strong>: Add shopping items with a USB barcode scanner, or use the camera scanner on the Shopping page</Li>
      </Ul>
    </>
  );
}

function CalDAVHelp() {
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

function KrogerHelp() {
  return (
    <>
      <P>Push your shopping list to your online Kroger or Mariano&apos;s cart.</P>
      <Ul>
        <Li><strong>Connect</strong>: In <Go>Settings &gt; Integrations</Go>, open the <strong>Kroger</strong> card, add your API credentials, connect your account (per-user OAuth), and pick your store</Li>
        <Li><strong>Send to Kroger</strong>: From the Shopping page, tap Send to Kroger to push unchecked items; match each item to a product (SKU) and set a quantity</Li>
        <Li>This is a one-way push to your cart on demand. It is not a two-way list sync</Li>
      </Ul>
    </>
  );
}

function VoiceApiHelp() {
  return (
    <>
      <P>Control and read Prism by voice through Home Assistant, Alexa skills, or Node-RED via the built-in Voice API.</P>
      <Ul>
        <Li><strong>Generate a token</strong> in <Go>Settings &gt; Security</Go></Li>
        <Li><strong>Pick a scope</strong>: Choose <strong>Voice API only (recommended)</strong> for Alexa / Home Assistant; it reaches the Voice API plus read-only REST sensors, not writes. Full access (legacy) is broader</Li>
        <Li>Point your automation platform at the Voice API with the token; see the Home Assistant and Voice API docs for endpoints</Li>
      </Ul>
    </>
  );
}
