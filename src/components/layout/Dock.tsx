'use client';

/**
 * The dock (#922): one labelled row of pages, More for the rest and for this
 * screen's jobs, and Sign in. On the wall it is out of the way (#1446):
 * nothing at rest, a Menu tab on a tap, and the dock as a drawer from the tab.
 *
 * Solid, with no blur, so it costs nothing on a slow tablet, and one row at
 * 1280x800. It is drawn over the page, so nothing on the page moves when it
 * comes and goes.
 */
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowUpDown, HelpCircle, LayoutGrid, ListChecks, LogIn, LogOut, MonitorCog, MoreHorizontal, RefreshCw, Vote } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ALL_NAV_ITEMS, type NavItem } from '@/lib/constants/navItems';
import { dockLayout, DOCK_SIZE_NARROW, MORE_TILE, PHONE_CARDS_EVENT, PHONE_REORDER_EVENT } from '@/lib/constants/dock';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useCalmIdle, isScreenResting } from '@/components/screensaver/calmMode';
import { openDeviceChecklist } from '@/components/displays/DeviceChecklist';
import { swallowRestOfTap } from '@/lib/hooks/useIdleDetection';
import { useHiddenPages } from '@/lib/hooks/useHiddenPages';
import { scopedHref, isNavActive, RETURN_PARAM } from '@/lib/utils/dashboardScope';
import { useReturnSlug } from '@/lib/hooks/useReturnSlug';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/components/providers/AuthProvider';
import { ScreenJobs } from './DashboardGrid';
import { AwayModeToggle } from '@/components/away-mode';
import { BabysitterModeToggle } from '@/components/babysitter-mode';
import { editLink } from '@/components/dashboard/useDashboardLayout';
import { FeedbackCard } from '@/components/feedback/FeedbackCard';
import { isReferendumOpen } from '@/lib/feedback/referendum';
import { phoneEditPlace, SCREENS_LIST } from '@/lib/displays/editPlace';

/** How long the wall's dock stays after the last touch. */
export const DOCK_WALL_MS = 10_000;
/** How long the Menu tab stays after the last touch (#1446). */
export const MENU_TAB_MS = 8_000;
/** How far up the Menu tab is pulled to open the dock (#1446). */
const PULL_PX = 24;
/** How close to the screen's edge a page swipe starts, how far and how fast it goes (#1087). */
const EDGE_PX = 24;
const SWIPE_PX = 60;
const SWIPE_MS = 700;
/**
 * The More panel's groups, in order (#1257): this screen first on a wall.
 * A phone is not a screen (#1354): Pages, then This phone (its own cards and
 * Reload), then Screens (into a screen's editor, Away, Babysitter), then Prism.
 */
const GROUPS_WALL = ['screen', 'pages', 'prism'] as const;
const GROUPS_NARROW = ['pages', 'phone', 'screens', 'prism'] as const;
/**
 * Each group in More is a panel of its own, so the three read apart at a
 * glance: this screen's jobs on a faint tint of the accent (they act on the
 * screen in hand), the pages on a faint grey, Prism's own on a plain border.
 */
const GROUP_PANEL: Record<(typeof GROUPS_NARROW | typeof GROUPS_WALL)[number], string> = {
  screen: 'border-primary/25 bg-primary/[0.06]',
  phone: 'border-primary/25 bg-primary/[0.06]',
  screens: 'border-primary/25 bg-primary/[0.06]',
  pages: 'border-border bg-muted/50',
  prism: 'border-border',
};

export interface DockProps {
  /** 'wall': hidden at rest behind a Menu word; 'page': always on screen. */
  mode: 'wall' | 'page';
  user?: { id: string; name: string; color?: string } | null;
  onLogin?: () => void;
  onLogout?: () => void;
  /**
   * This screen's jobs (Edit layout, Reload, Screensaver...), shown in More.
   * Left out, More has the jobs every page can do (#1257).
   */
  screenJobs?: React.ReactNode;
  /** A phone on a dashboard of cards: This phone has Cards and Reorder (#1354). */
  cardTools?: boolean;
}

/** Where Edit layout goes from a page: this screen's dashboard, with the editor open (#1257). */
export function screenEditHref(pathname: string | null | undefined, search?: { get(k: string): string | null } | null): string {
  return editLink(scopedHref('/', pathname, search));
}

/**
 * This screen's jobs on a page that brings none of its own (#1257). Edit
 * layout goes to the screen's dashboard with the editor open; the screensaver
 * starts here, since it lives over every page; Reload, Away and Babysitter act
 * in place. A signed-in child has no Edit layout. A phone has no This screen
 * group (#1354).
 */
function PageScreenJobs({ editHref, close }: { editHref: string; close: () => void }) {
  const { activeUser, requireAuth } = useAuth();
  const router = useRouter();
  const edit = async () => {
    close();
    const user = activeUser ?? await requireAuth('Sign in to edit', "Enter a parent's PIN to edit the dashboard layout.", { parentsOnly: true });
    if (!user || user.role !== 'parent') return;
    router.push(editHref);
  };
  return (
    <ScreenJobs
      labelled
      onEditClick={activeUser && activeUser.role !== 'parent' ? undefined : () => { void edit(); }}
      onScreensaverClick={() => { close(); window.dispatchEvent(new Event('prism:screensaver')); }}
    />
  );
}

/**
 * A phone's way into the editor (#1353): from a phone you edit a screen,
 * never the phone. A parent only, asked for as Edit layout on the wall asks.
 */
function PhoneEditScreen({ close }: { close: () => void }) {
  const t = useTranslations('common');
  const { activeUser, requireAuth } = useAuth();
  const router = useRouter();
  const open = async () => {
    close();
    // Two or more screens go to the screens list, whose Settings PIN is the
    // one asked (#1528): asking here as well asked twice.
    const first = await fetch('/api/displays').catch(() => null);
    const known = first?.ok ? ((await first.json()).displays ?? []) as Array<{ id: string }> : null;
    if (known && known.length > 1) { router.push(SCREENS_LIST); return; }
    const user = activeUser ?? await requireAuth('Sign in to edit', "Enter a parent's PIN to edit a screen.", { parentsOnly: true });
    if (!user || user.role !== 'parent') return;
    const res = known ? null : await fetch('/api/displays').catch(() => null);
    if (!known && !res?.ok) { router.push(SCREENS_LIST); return; }
    await go(known ?? ((await res!.json()).displays ?? []) as Array<{ id: string }>);
  };
  const go = async (screens: Array<{ id: string }>) => {
    let defaultId: string | null = null;
    if (screens.length === 0) {
      const r = await fetch('/api/layouts').catch(() => null);
      const list = (r?.ok ? (await r.json()).layouts : null) as Array<{ id: string; isDefault?: boolean }> | null;
      defaultId = (list?.find((l) => l.isDefault) ?? list?.[0])?.id ?? null;
    }
    router.push(phoneEditPlace(screens, defaultId));
  };
  return (
    <button type="button" onClick={() => { void open(); }} className={MORE_TILE} data-screen-job="edit-a-screen">
      <MonitorCog className="h-5 w-5" />
      <span className="whitespace-nowrap">{t('nav.editAScreen', { defaultValue: 'Edit a screen' })}</span>
    </button>
  );
}

/**
 * More > This phone (#1354): what this phone keeps for itself. Cards and
 * Reorder act on its dashboard of cards, so they show only there; each waits
 * for More to close before it starts.
 */
function PhoneJobs({ cardTools, after }: { cardTools: boolean; after: (event: string) => void }) {
  const t = useTranslations('common');
  return (
    <>
      {cardTools && (
        <>
          <button type="button" onClick={() => after(PHONE_CARDS_EVENT)} className={MORE_TILE} data-phone-job="cards">
            <LayoutGrid className="h-5 w-5" />
            <span className="whitespace-nowrap">{t('nav.cards', { defaultValue: 'Cards' })}</span>
          </button>
          <button type="button" onClick={() => after(PHONE_REORDER_EVENT)} className={MORE_TILE} data-phone-job="reorder">
            <ArrowUpDown className="h-5 w-5" />
            <span className="whitespace-nowrap">{t('nav.reorder', { defaultValue: 'Reorder' })}</span>
          </button>
        </>
      )}
      <button type="button" onClick={() => window.location.reload()} className={MORE_TILE} aria-label="Refresh page" data-phone-job="reload">
        <RefreshCw className="h-5 w-5" />
        <span>{t('nav.reload', { defaultValue: 'Reload' })}</span>
      </button>
    </>
  );
}

export function Dock({ mode, user, onLogin, onLogout, screenJobs, cardTools = false }: DockProps) {
  const t = useTranslations('common');
  const pathname = usePathname();
  const returnSlug = useReturnSlug();
  const search = returnSlug ? { get: (k: string) => (k === RETURN_PARAM ? returnSlug : null) } : null;
  const { filterNavItems, dockPages } = useHiddenPages();
  // A phone has room for five pages and More; Sign in moves into More (#924).
  const narrow = useIsMobile();
  // The wall's dock is dark with light ink; a phone's follows the theme (glass).
  const ink = narrow ? 'text-foreground/75 hover:bg-foreground/[0.08]' : 'text-white/85 hover:bg-white/10';
  const inkActive = narrow ? 'bg-foreground/[0.08] text-primary' : 'bg-white/15 text-white';
  // A signed-in child has no way into the editor, so no Edit a screen (#1353).
  const { activeUser } = useAuth();
  const canEdit = !activeUser || activeUser.role === 'parent';
  const { dock, more } = dockLayout(filterNavItems(ALL_NAV_ITEMS), dockPages, narrow ? DOCK_SIZE_NARROW : undefined);
  const [moreOpen, setMoreOpen] = React.useState(false);
  // A This phone job waiting for More to close (#1354): Cards opens a sheet
  // of its own, and Reorder needs the page clear.
  const pendingPhoneJob = React.useRef<string | null>(null);
  const afterMore = (event: string) => { pendingPhoneJob.current = event; setMoreOpen(false); };
  // The open question (#1311) asks in a window of its own, from Feedback beside Help.
  const [feedbackOpen, setFeedbackOpen] = React.useState(false);
  // In More, Settings sits with Help and Sign in under Prism (#1257); the rest are pages.
  const settingsItem = more.find((i) => i.href === '/settings');
  const pages = more.filter((i) => i.href !== '/settings');

  // The wall (#1446): nothing at rest. A tap brings up the Menu tab and does
  // nothing else; the tab, tapped or pulled up, opens the dock as a drawer.
  // The tab goes after MENU_TAB_MS of quiet, the dock after DOCK_WALL_MS.
  const [shown, setShown] = React.useState(mode === 'page');
  const [tab, setTab] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const stage = React.useRef<'rest' | 'tab' | 'dock'>('rest');
  const toRest = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    stage.current = 'rest';
    setShown(false);
    setTab(false);
  }, []);
  const showTab = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    stage.current = 'tab';
    setTab(true);
    timer.current = setTimeout(toRest, MENU_TAB_MS);
  }, [toRest]);
  const openDock = React.useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    stage.current = 'dock';
    setTab(false);
    setShown(true);
    timer.current = setTimeout(toRest, DOCK_WALL_MS);
  }, [toRest]);
  React.useEffect(() => {
    if (mode !== 'wall') return;
    const onDown = (e: PointerEvent) => {
      // A tap that wakes a resting screen (idle, Away, Babysitter) only wakes it.
      if (isScreenResting()) return;
      // A card over the dashboard with buttons of its own (#1003) takes its taps.
      if (e.target instanceof Element && e.target.closest('[data-takes-taps]')) return;
      if (stage.current === 'dock') { openDock(); return; }
      if (stage.current === 'tab') { showTab(); return; }
      // At rest the tap brings the tab and nothing else, unless a window is
      // open, whose controls a tap is meant for.
      if (!document.querySelector('[role="dialog"]')) {
        e.stopPropagation();
        swallowRestOfTap();
      }
      showTab();
    };
    const onKey = () => { if (stage.current === 'rest' && !isScreenResting()) showTab(); };
    window.addEventListener('pointerdown', onDown, { capture: true, passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, { capture: true });
      window.removeEventListener('keydown', onKey);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [mode, openDock, showTab]);
  // Idle now (#1441): More and the dock go with the screen, whichever page
  // put the job in More. Left open, More covered the idle scene, so the tap
  // seemed to do nothing.
  React.useEffect(() => {
    const goIdle = () => {
      setMoreOpen(false);
      if (mode !== 'wall') return;
      toRest();
    };
    window.addEventListener('prism:screensaver', goIdle);
    return () => window.removeEventListener('prism:screensaver', goIdle);
  }, [mode, toRest]);
  const visible = mode === 'page' || shown || moreOpen;
  // Pulling the tab up opens the dock, as a tap on it does.
  const pull = React.useRef<number | null>(null);
  // The wall's Menu word fades with the rest when the display goes idle (#926).
  const calm = useCalmIdle();

  // The dashboard is "Home" on the dock, as on the wall's design.
  // A phone: a swipe from the screen's edge moves along the dock's row (#1087).
  // From the left edge to the previous page, from the right edge to the next.
  // Only from the edge, so a page's own sideways swipe (Calendar's dates,
  // Shopping's lists) keeps the middle of the screen.
  const router = useRouter();
  const rowRef = React.useRef({ dock, pathname, search });
  // Kept current after each render, for the swipe handler to read.
  React.useEffect(() => { rowRef.current = { dock, pathname, search }; });
  React.useEffect(() => {
    if (!narrow) return;
    let start: { x: number; y: number; t: number; dir: -1 | 1 } | null = null;
    const onStart = (e: TouchEvent) => {
      start = null;
      if (e.touches.length !== 1 || document.querySelector('[role="dialog"]')) return;
      const { clientX: x, clientY: y } = e.touches[0]!;
      if (x <= EDGE_PX) start = { x, y, t: Date.now(), dir: -1 };
      else if (x >= window.innerWidth - EDGE_PX) start = { x, y, t: Date.now(), dir: 1 };
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      start = null;
      const end = e.changedTouches[0];
      if (!s || !end) return;
      const dx = end.clientX - s.x;
      const dy = end.clientY - s.y;
      // Towards the middle, mostly sideways, far enough and quick.
      if (Math.sign(dx) !== -s.dir || Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 1.5 * Math.abs(dy) || Date.now() - s.t > SWIPE_MS) return;
      const { dock: row, pathname: path, search: q } = rowRef.current;
      const at = row.findIndex((i) => isNavActive(i.href, path, q));
      const to = row[at + s.dir];
      if (at < 0 || !to) return;
      router.push(scopedHref(to.href, path, q));
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchend', onEnd);
    };
  }, [narrow, router]);

  const label = (item: NavItem) => (item.href === '/' ? t('nav.home', { defaultValue: 'Home' }) : t(item.i18nKey, { defaultValue: item.label }));
  const link = (item: NavItem, inMore = false) => {
    const active = isNavActive(item.href, pathname, search);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={scopedHref(item.href, pathname, search)}
        onClick={() => setMoreOpen(false)}
        aria-current={active ? 'page' : undefined}
        className={
          // Rounded corners, not a pill: round, the highlight behind a long
          // word ("Shopping") became an oval crowding its label (#1068).
          inMore
            ? cn(MORE_TILE, 'transition-colors', active && 'bg-muted')
            : cn('flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl text-caption font-medium transition-colors', ink, narrow ? 'min-w-[44px] flex-1 px-0.5' : 'min-w-[64px] px-3', active && inkActive)
        }
        data-dock-item={item.href}
      >
        <Icon className="h-5 w-5" />
        <span className={cn('whitespace-nowrap', narrow && !inMore && 'max-w-full truncate')}>{label(item)}</span>
      </Link>
    );
  };

  return (
    <>
      {/* The Menu tab on the bottom edge (#989, #1446): off screen at rest,
          up after a tap, and a tap on it or a pull up opens the dock. Over the
          wallpaper it is the dock's own dark glass, so white text reads on a
          photo and on a pale page such as the bus map alike; the theme's card
          colours with no wallpaper. */}
      {mode === 'wall' && !visible && !calm && (
        <button
          type="button"
          className={cn(
            'fixed bottom-0 left-1/2 z-40 flex h-[44px] min-w-[140px] -translate-x-1/2 touch-none items-end justify-center transition-[transform,visibility] duration-300 motion-reduce:duration-0',
            // Hidden once it has slid away, so nothing finds it at rest.
            tab ? 'visible translate-y-0' : 'pointer-events-none invisible translate-y-full',
          )}
          onClick={openDock}
          onPointerDown={(e) => { pull.current = e.clientY; e.currentTarget.setPointerCapture?.(e.pointerId); }}
          onPointerMove={(e) => { if (pull.current !== null && pull.current - e.clientY >= PULL_PX) { pull.current = null; openDock(); } }}
          onPointerUp={() => { pull.current = null; }}
          onPointerCancel={() => { pull.current = null; }}
          aria-label={t('nav.menu', { defaultValue: 'Menu' })}
          aria-hidden={!tab || undefined}
          tabIndex={tab ? 0 : -1}
          data-dock-menu
          data-shown={tab || undefined}
        >
          <span
            className="flex h-[40px] w-[140px] items-center justify-center overflow-hidden rounded-t-[999px] border border-b-0 border-white/25 bg-[rgb(22_17_13/0.72)] text-body font-medium text-white backdrop-blur-md [html:not([data-wallpaper])_&]:border-border [html:not([data-wallpaper])_&]:bg-card/90 [html:not([data-wallpaper])_&]:text-foreground"
            style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
            data-dock-menu-tab
          >
            {t('nav.menu', { defaultValue: 'Menu' })}
          </span>
        </button>
      )}

      <nav
        aria-label={t('nav.label', { defaultValue: 'Pages' })}
        className={cn(
          'fixed bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex items-center rounded-[20px] shadow-2xl transition-[opacity,transform] duration-200',
          // A phone: the full width less a margin, each item an equal share. The
          // bar is frosted glass in the theme's own light or dark, so the page
          // reads through it as it scrolls under; Reduced performance drops the
          // blur, so there the bar goes near solid.
          narrow
            ? 'inset-x-2 justify-between p-1 border border-border/60 bg-background/70 backdrop-blur-xl backdrop-saturate-150 [html.performance-mode_&]:bg-background/95'
            : 'left-1/2 -translate-x-1/2 gap-1 p-1.5 bg-[rgb(22_17_13)]',
          // On the wall the dock is a drawer from the bottom edge (#1446).
          visible ? 'opacity-100' : cn('pointer-events-none opacity-0', mode === 'wall' ? 'translate-y-[calc(100%+2rem)]' : 'translate-y-4'),
        )}
        aria-hidden={!visible || undefined}
        data-dock
        data-dock-mode={mode}
      >
        {dock.map((item) => link(item))}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={cn('flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl text-caption font-medium', ink, narrow ? 'min-w-[44px] flex-1 px-0.5' : 'min-w-[64px] px-3')}
          data-dock-more
        >
          <MoreHorizontal className="h-5 w-5" />
          <span>{t('nav.more', { defaultValue: 'More' })}</span>
        </button>
        {!narrow && <button
          type="button"
          onClick={user ? onLogout : onLogin}
          className="flex min-h-[56px] min-w-[64px] flex-col items-center justify-center gap-1 rounded-2xl px-3 text-caption font-medium text-white/85 hover:bg-white/10"
          data-dock-sign
        >
          {user ? <LogOut className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
          <span className="max-w-[6rem] truncate">{user ? user.name : t('nav.signIn', { defaultValue: 'Sign in' })}</span>
        </button>}
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent
          className="max-w-2xl"
          data-dock-more-panel
          // Once More has gone, start what This phone asked for.
          onCloseAutoFocus={(e) => {
            const event = pendingPhoneJob.current;
            if (!event) return;
            pendingPhoneJob.current = null;
            e.preventDefault();
            window.dispatchEvent(new CustomEvent(event, { detail: { active: true } }));
          }}
        >
          <DialogTitle>{t('nav.more', { defaultValue: 'More' })}</DialogTitle>
          {/* One tile for everything, in three groups (#1257). On a wall this
              screen's jobs lead; on a phone, the pages. */}
          {(narrow ? GROUPS_NARROW : GROUPS_WALL).map((group) => {
            if (group === 'pages' && pages.length === 0) return null;
            const title = group === 'screen'
              ? t('nav.thisScreen', { defaultValue: 'This screen' })
              : group === 'phone' ? t('nav.thisPhone', { defaultValue: 'This phone' })
              : group === 'screens' ? t('nav.screens', { defaultValue: 'Screens' })
              : group === 'pages' ? t('nav.pages', { defaultValue: 'Pages' }) : t('nav.prism', { defaultValue: 'Prism' });
            return (
              <section
                key={group}
                className={cn('flex flex-col gap-2 rounded-2xl border p-3', GROUP_PANEL[group])}
                data-dock-more-group={group}
                data-dock-screen-jobs={group === 'screen' || undefined}
                data-dock-pages={group === 'pages' || undefined}
                data-dock-prism={group === 'prism' || undefined}
              >
                <p className="m-0 px-1 text-caption font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
                {/* Five a row on a wall (#1006). */}
                <div
                  className="grid grid-cols-3 gap-2 sm:grid-cols-5"
                  data-dock-more-tiles
                  data-dock-jobs-grid={group === 'screen' || undefined}
                  data-dock-more-grid={group === 'pages' || undefined}
                  data-dock-prism-grid={group === 'prism' || undefined}
                >
                  {group === 'screen' && (screenJobs ?? <PageScreenJobs editHref={screenEditHref(pathname, search)} close={() => setMoreOpen(false)} />)}
                  {group === 'phone' && <PhoneJobs cardTools={cardTools} after={afterMore} />}
                  {/* A signed-in child has no way into the editor (#1353), but keeps Away and Babysitter. */}
                  {group === 'screens' && (
                    <>
                      {canEdit && <PhoneEditScreen close={() => setMoreOpen(false)} />}
                      <AwayModeToggle showLabel size="default" className={MORE_TILE} data-screen-job="away" />
                      <BabysitterModeToggle showLabel size="default" className={MORE_TILE} data-screen-job="babysitter" />
                    </>
                  )}
                  {group === 'pages' && pages.map((item) => link(item, true))}
                  {group === 'prism' && (
                    <>
                      {settingsItem && link(settingsItem, true)}
                      <Link href="/help" onClick={() => setMoreOpen(false)} className={cn(MORE_TILE, pathname === '/help' && 'bg-muted')} data-dock-item="/help">
                        <HelpCircle className="h-5 w-5" />
                        <span className="whitespace-nowrap">{t('nav.help', { defaultValue: 'Help' })}</span>
                      </Link>
                      {/* Beside Help while a question is open (#1311): asked on a tap, never in the way. */}
                      {isReferendumOpen() && (
                        <button
                          type="button"
                          onClick={() => { setMoreOpen(false); setFeedbackOpen(true); }}
                          className={MORE_TILE}
                          data-dock-feedback
                        >
                          <Vote className="h-5 w-5" />
                          <span className="whitespace-nowrap">{t('nav.feedback', { defaultValue: 'Feedback' })}</span>
                        </button>
                      )}
                      {/* On a wall only (#1003): This screen's jobs already fill their row of five. */}
                      {!narrow && (
                        <button type="button" onClick={() => { setMoreOpen(false); openDeviceChecklist(); }} className={MORE_TILE} data-dock-device-setup>
                          <ListChecks className="h-5 w-5" />
                          <span className="whitespace-nowrap">{t('nav.deviceChecklist', { defaultValue: 'Device setup' })}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => { setMoreOpen(false); (user ? onLogout : onLogin)?.(); }}
                        className={MORE_TILE}
                        aria-label={user ? `Sign out ${user.name}` : undefined}
                        data-dock-sign
                      >
                        {user ? <LogOut className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
                        <span className="max-w-[6rem] truncate">{user ? user.name : t('nav.signIn', { defaultValue: 'Sign in' })}</span>
                      </button>
                    </>
                  )}
                </div>
              </section>
            );
          })}
        </DialogContent>
      </Dialog>

      <Dialog open={feedbackOpen} onOpenChange={setFeedbackOpen}>
        <DialogContent className="max-w-md" data-feedback-dialog>
          <DialogTitle>{t('nav.feedback', { defaultValue: 'Feedback' })}</DialogTitle>
          <FeedbackCard showHeading={false} />
        </DialogContent>
      </Dialog>
    </>
  );
}
