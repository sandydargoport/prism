'use client';

import { useState, useMemo } from 'react';
import { HelpCircle, Search, ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { PageWrapper } from '@/components/layout';
import { SubpageHeader } from '@/components/layout';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useUrlParam } from '@/lib/hooks/useUrlParam';
import { WhatsNewHelp } from './sections/WhatsNewHelp';
import { GettingStarted } from './sections/GettingStarted';
import { GlanceHelp } from './sections/GlanceHelp';
import { GettingAroundHelp } from './sections/GettingAroundHelp';
import { ScreensHelp } from './sections/ScreensHelp';
import { Roles } from './sections/Roles';
import { DashboardHelp } from './sections/DashboardHelp';
import { MobileDashboardHelp } from './sections/MobileDashboardHelp';
import { CalendarHelp } from './sections/CalendarHelp';
import { TasksHelp } from './sections/TasksHelp';
import { ChoresHelp } from './sections/ChoresHelp';
import { GoalsHelp } from './sections/GoalsHelp';
import { ShoppingHelp } from './sections/ShoppingHelp';
import { MealsHelp } from './sections/MealsHelp';
import { MessagesHelp } from './sections/MessagesHelp';
import { BirthdaysHelp } from './sections/BirthdaysHelp';
import { WishesHelp } from './sections/WishesHelp';
import { PhotosHelp } from './sections/PhotosHelp';
import { AwayModeHelp } from './sections/AwayModeHelp';
import { BabysitterHelp } from './sections/BabysitterHelp';
import { IdleHelp } from './sections/IdleHelp';
import { SettingsHelp } from './sections/SettingsHelp';
import { IntegrationsHelp } from './sections/IntegrationsHelp';
import { PwaHelp } from './sections/PwaHelp';
import { ShortcutsHelp } from './sections/ShortcutsHelp';
import { TroubleshootingHelp } from './sections/TroubleshootingHelp';
import { RecipesHelp } from './sections/RecipesHelp';
import { WeekendHelp } from './sections/WeekendHelp';
import { TravelHelp } from './sections/TravelHelp';
import { MaintenanceHelp } from './sections/MaintenanceHelp';
import { BusHelp } from './sections/BusHelp';
import { InputHelp } from './sections/InputHelp';
import { CalDAVHelp } from './sections/CalDAVHelp';
import { KrogerHelp } from './sections/KrogerHelp';
import { VoiceApiHelp } from './sections/VoiceApiHelp';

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
  // A link can name a section (/help?section=screens); after that, what was pressed here.
  const linked = useUrlParam('section');
  const [chosen, setActiveSection] = useState<string | null | undefined>(undefined);
  const activeSection = chosen === undefined && sections.some((s) => s.id === linked) ? linked : chosen;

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
