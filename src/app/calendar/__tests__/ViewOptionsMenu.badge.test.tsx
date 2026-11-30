/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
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
