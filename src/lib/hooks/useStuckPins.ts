'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Marks each sticky pin (`[data-scroll-pin]`) inside a scroll box with
 * `data-stuck` while it is held at the top with its own section scrolled
 * under it (#1550). Until then the pin has no background, so on a
 * see-through card it does not read as a band.
 *
 * Also says how far the rows are scrolled under it, as `--pin-over` on the
 * section, for a card with nothing to paint behind the pin: there the rows are
 * cut off at its lower edge instead (globals.css "Pinned agenda day").
 */
export function useStuckPins(): (el: HTMLElement | null) => void {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const frame = useRef(0);

  const update = useCallback(() => {
    if (!box) return;
    const top = box.getBoundingClientRect().top;
    box.querySelectorAll<HTMLElement>('[data-scroll-pin]').forEach((pin) => {
      const scope = pin.closest<HTMLElement>('[data-scroll-pin-scope]') ?? pin.parentElement;
      const r = scope?.getBoundingClientRect();
      const stuck = !!r && r.top < top - 0.5 && r.bottom > top;
      if (stuck) pin.setAttribute('data-stuck', '');
      else pin.removeAttribute('data-stuck');
      const rows = pin.nextElementSibling;
      const over = stuck && rows ? Math.max(0, pin.getBoundingClientRect().bottom - rows.getBoundingClientRect().top) : 0;
      scope?.style.setProperty('--pin-over', `${over}px`);
    });
  }, [box]);

  useEffect(() => {
    if (!box) return;
    const onScroll = () => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(update);
    };
    update();
    box.addEventListener('scroll', onScroll, { passive: true });
    const observer = new MutationObserver(onScroll);
    observer.observe(box, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame.current);
      box.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, [box, update]);

  return setBox;
}
