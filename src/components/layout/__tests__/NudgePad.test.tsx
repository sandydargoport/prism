/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { NudgePad } from '../NudgePad';

/** A widget with room for `room` more steps. */
function Pad({ room, onStep }: { room: number; onStep: () => void }) {
  const [left, setLeft] = useState(room);
  return <NudgePad name="Clock" can={() => left > 0} onNudge={() => { onStep(); setLeft((n) => n - 1); }} />;
}

const press = (b: HTMLElement) => { fireEvent.pointerDown(b); fireEvent.pointerUp(b); fireEvent.click(b, { detail: 1 }); };

describe('NudgePad (#1536)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('steps once a press, and by keyboard', () => {
    const onStep = jest.fn();
    render(<Pad room={10} onStep={onStep} />);
    press(screen.getByRole('button', { name: 'Right' }));
    expect(onStep).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Right' }), { detail: 0 });
    expect(onStep).toHaveBeenCalledTimes(2);
  });

  it('repeats while held, stops on release, and the release is not one more step', () => {
    const onStep = jest.fn();
    render(<Pad room={100} onStep={onStep} />);
    const right = screen.getByRole('button', { name: 'Right' });
    fireEvent.pointerDown(right);
    for (let i = 0; i < 20; i++) act(() => { jest.advanceTimersByTime(50); });
    fireEvent.pointerUp(right);
    fireEvent.click(right, { detail: 1 });
    const held = onStep.mock.calls.length;
    expect(held).toBeGreaterThan(3);
    act(() => { jest.advanceTimersByTime(2000); });
    expect(onStep).toHaveBeenCalledTimes(held);
    // The next press is a step again.
    press(right);
    expect(onStep).toHaveBeenCalledTimes(held + 1);
  });

  it('stops by itself at the edge', () => {
    const onStep = jest.fn();
    render(<Pad room={3} onStep={onStep} />);
    const right = screen.getByRole('button', { name: 'Right' });
    fireEvent.pointerDown(right);
    for (let i = 0; i < 40; i++) act(() => { jest.advanceTimersByTime(50); });
    expect(onStep).toHaveBeenCalledTimes(3);
    expect((right as HTMLButtonElement).disabled).toBe(true);
  });
});
