/**
 * @jest-environment node
 */

/**
 * next-intl logged ENVIRONMENT_FALLBACK ("There is no `timeZone` configured")
 * on every server render, and in the production build, because the provider
 * was given no time zone. It is now given the zone the page runs in.
 */
import React from 'react';
import { renderToString } from 'react-dom/server';

const received: Array<Record<string, unknown>> = [];
jest.mock('next-intl', () => ({
  NextIntlClientProvider: (props: Record<string, unknown> & { children: React.ReactNode }) => {
    received.push(props);
    return props.children;
  },
}));
jest.mock('@/lib/utils/sharedGet', () => ({ sharedGet: jest.fn(() => new Promise(() => {})) }));

import { LocaleProvider } from '../LocaleProvider';

describe('LocaleProvider', () => {
  it('gives next-intl a time zone, the one the page runs in', () => {
    renderToString(<LocaleProvider><span /></LocaleProvider>);
    expect(received).toHaveLength(1);
    expect(received[0]!.timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(typeof received[0]!.timeZone).toBe('string');
  });
});
