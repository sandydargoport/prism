/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { CalendarWidgetControls } from '@/components/widgets/CalendarWidgetControls';
import { ViewOptionsMenu } from '../ViewOptionsMenu';

/**
 * The View button's badge counts options changed from their defaults. Grid
 * lines is on by default (#1406), so on adds nothing and off counts as one.
 */
const base = {
  displayMode: 'inline' as const,
  onDisplayModeChange: jest.fn(),
  onWeeksBorderedChange: jest.fn(),
  hideWeekends: false,
  onHideWeekendsChange: jest.fn(),
  showNotes: false,
  onShowNotesChange: jest.fn(),
  weekendsApplicable: true,
  notesApplicable: true,
  displayApplicable: true,
  overlays: { events: true, meals: true, chores: true, tasks: true },
  onOverlaysChange: jest.fn(),
  showOverlayRows: true,
  onReset: jest.fn(),
};

describe('View options badge and Grid lines', () => {
  it('shows no badge with Grid lines on, the default', () => {
    render(<ViewOptionsMenu {...base} weeksBordered />);
    expect(screen.getByRole('button').textContent).not.toMatch(/\d/);
  });

  it('counts Grid lines off as a change', () => {
    render(<ViewOptionsMenu {...base} weeksBordered={false} />);
    expect(screen.getByRole('button').textContent).toMatch(/1$/);
  });
});

// Agenda draws Cards and Inline differently, so the widget's menu offers the
// choice there; hidden, it was counted on the badge with nothing to change.
it("offers Cards and Inline in the dashboard widget's Agenda", () => {
  const setDisplayMode = jest.fn();
  const none = jest.fn();
  render(
    <CalendarWidgetControls
      viewType="agenda" setViewType={none} availableViews={['agenda']} resolvedView="agenda"
      widgetBordered={false} setWidgetBordered={none} mergedView={false} setMergedView={none}
      showNotes={false} setShowNotes={none} notesSupported={false} transparentMode={false} showMerge={false}
      displayMode="cards" setDisplayMode={setDisplayMode} hideWeekends={false} setHideWeekends={none}
      overlays={base.overlays} setOverlays={none} goToPrevious={none} goToToday={none} goToNext={none}
    />,
  );
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button', { name: /cards/i })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /inline/i }));
  expect(setDisplayMode).toHaveBeenCalledWith('inline');
});
