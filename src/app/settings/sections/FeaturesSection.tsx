'use client';

import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { useHiddenPages } from '@/lib/hooks/useHiddenPages';
import { HIDEABLE_NAV_ITEMS } from '@/lib/constants/navItems';
import { DEFAULT_DOCK_HREFS, DOCK_SIZE } from '@/lib/constants/dock';

export function FeaturesSection() {
  const { hiddenPages, loaded, setHiddenPages, dockPages, setDockPages } = useHiddenPages();
  // The dock's pages (#925): Home is always on it; up to five more. A page
  // that is switched off stays in the list, so it comes back when switched on,
  // but it does not take one of the places (#1173).
  const onDock = dockPages ?? [...DEFAULT_DOCK_HREFS];
  const placesTaken = onDock.filter((h) => h === '/' || !hiddenPages.includes(h)).length;
  const dockFull = placesTaken >= DOCK_SIZE;
  const toggleDock = (href: string) => {
    if (onDock.includes(href)) setDockPages(onDock.filter((h) => h !== href));
    else if (!dockFull) setDockPages([...onDock, href]);
  };

  // The dock's order (#1174): the pages on the dock, in the order the dock
  // shows them. Moving one swaps it with its neighbour in the saved list, so a
  // page that is switched off keeps its place for when it comes back.
  const ordered = onDock
    .filter((h) => h !== '/' && h !== '/settings' && !hiddenPages.includes(h))
    .map((h) => HIDEABLE_NAV_ITEMS.find((i) => i.href === h))
    .filter((i): i is (typeof HIDEABLE_NAV_ITEMS)[number] => !!i);
  const moveDock = (index: number, by: -1 | 1) => {
    const a = ordered[index];
    const b = ordered[index + by];
    if (!a || !b) return;
    const next = [...onDock];
    next[next.indexOf(a.href)] = b.href;
    next[onDock.indexOf(b.href)] = a.href;
    setDockPages(next);
  };

  const togglePage = (href: string) => {
    const isCurrentlyHidden = hiddenPages.includes(href);
    if (isCurrentlyHidden) {
      setHiddenPages(hiddenPages.filter((h) => h !== href));
      // Its place was given away while it was off; it comes back in More.
      if (dockFull && onDock.includes(href)) setDockPages(onDock.filter((h) => h !== href));
    } else {
      setHiddenPages([...hiddenPages, href]);
    }
  };

  if (!loaded) return null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">Features</h2>
        <p className="text-muted-foreground">
          Choose which pages appear in the navigation. Hidden pages are removed
          from all menus but can still be reached by URL.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Navigation Pages</CardTitle>
          <CardDescription>
            Toggle pages on or off. Dashboard and Settings are always visible.
            The dock holds Home and up to five pages you tick; the rest are one
            tap away in More.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {HIDEABLE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isEnabled = !hiddenPages.includes(item.href);
            return (
              <div key={item.href} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Icon className="h-5 w-5 text-muted-foreground" />
                  <span className="text-sm font-medium">{item.label}</span>
                </div>
                <div className="flex items-center gap-4">
                  {item.href !== '/settings' && (
                    <label className="flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={isEnabled && onDock.includes(item.href)}
                        disabled={!isEnabled || (!onDock.includes(item.href) && dockFull)}
                        onChange={() => toggleDock(item.href)}
                        data-dock-choice={item.href}
                      />
                      On the dock
                    </label>
                  )}
                  <Switch
                    checked={isEnabled}
                    onCheckedChange={() => togglePage(item.href)}
                    className="data-[state=checked]:bg-blue-500"
                  />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {ordered.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Dock order</CardTitle>
            <CardDescription>
              The dock shows Home first, then these pages from left to right.
              On a phone, the pages past the fourth place move into More.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-1" data-testid="dock-order">
              {ordered.map((item, i) => {
                const Icon = item.icon;
                return (
                  <li key={item.href} className="flex items-center justify-between" data-dock-order={item.href}>
                    <div className="flex items-center gap-3">
                      <Icon className="h-5 w-5 text-muted-foreground" />
                      <span className="text-sm font-medium">{item.label}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="flex h-11 w-11 items-center justify-center rounded-md border text-lg disabled:opacity-30"
                        aria-label={`Move ${item.label} earlier`}
                        disabled={i === 0}
                        onClick={() => moveDock(i, -1)}
                      >
                        &uarr;
                      </button>
                      <button
                        type="button"
                        className="flex h-11 w-11 items-center justify-center rounded-md border text-lg disabled:opacity-30"
                        aria-label={`Move ${item.label} later`}
                        disabled={i === ordered.length - 1}
                        onClick={() => moveDock(i, 1)}
                      >
                        &darr;
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
