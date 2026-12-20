/** @jest-environment jsdom */
/**
 * The event sheet offers Count down to this (#1593), which points the
 * dashboard's Countdown at the event and says so in a toast.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EventSheet } from '../EventSheet';
import { countDownToEvent } from '@/lib/countdownToEvent';
import { toast } from '@/components/ui/use-toast';

jest.mock('@/components/providers', () => ({
  useAuth: () => ({ activeUser: { id: 'p1', role: 'parent' }, requireAuth: jest.fn() }),
  useTimeFormat: () => ({ timeFormat: '12h', displayTimezone: 'America/Chicago', householdTimezone: 'America/Chicago' }),
}));
jest.mock('@/lib/countdownToEvent', () => ({ countDownToEvent: jest.fn(async () => true) }));
jest.mock('@/components/ui/use-toast', () => ({ toast: jest.fn() }));

const event = {
  id: 'ev-1', title: 'Science fair', startTime: new Date('2027-03-05T21:00:00Z'), endTime: new Date('2027-03-05T22:00:00Z'),
  allDay: false, color: '#3366ff', calendarName: 'Family',
};

it('counts the dashboard down to the event and confirms it', async () => {
  const onClose = jest.fn();
  render(<EventSheet event={event} onClose={onClose} onEdit={jest.fn()} onDeleted={jest.fn()} canHide={false} onHiddenChange={jest.fn()} dashboardId="kitchen" />);
  fireEvent.click(screen.getByRole('button', { name: 'Count down to this' }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'Counting down to Science fair' }));
  expect(countDownToEvent).toHaveBeenCalledWith(event, 'America/Chicago', 'kitchen');
  expect(onClose).toHaveBeenCalled();
});
