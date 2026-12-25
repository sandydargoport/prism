/** @jest-environment jsdom */
import { render, screen, waitFor } from '@testing-library/react';
import {
  COOKIES_BLOCKED_MESSAGE,
  CookiesBlockedNotice,
  areCookiesBlocked,
} from '../CookiesBlockedNotice';

describe('CookiesBlockedNotice', () => {
  const originalCookieEnabled = Object.getOwnPropertyDescriptor(
    window.navigator,
    'cookieEnabled'
  );
  const originalCookieDesc =
    Object.getOwnPropertyDescriptor(Document.prototype, 'cookie') ??
    Object.getOwnPropertyDescriptor(document, 'cookie');

  afterEach(() => {
    if (originalCookieEnabled) {
      Object.defineProperty(window.navigator, 'cookieEnabled', originalCookieEnabled);
    }
    if (originalCookieDesc) {
      Object.defineProperty(document, 'cookie', originalCookieDesc);
    }
  });

  it('hides the notice when cookies are allowed', async () => {
    Object.defineProperty(window.navigator, 'cookieEnabled', {
      value: true,
      configurable: true,
    });
    let jar = '';
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => jar,
      set: (val: string) => {
        if (val.includes('max-age=0')) {
          jar = '';
        } else {
          jar = val.split(';')[0] ?? '';
        }
      },
    });

    expect(areCookiesBlocked()).toBe(false);
    render(<CookiesBlockedNotice />);
    await waitFor(() => {
      expect(screen.queryByText(COOKIES_BLOCKED_MESSAGE)).toBeNull();
    });
  });

  it('shows the notice when navigator.cookieEnabled is false', async () => {
    Object.defineProperty(window.navigator, 'cookieEnabled', {
      value: false,
      configurable: true,
    });

    expect(areCookiesBlocked()).toBe(true);
    render(<CookiesBlockedNotice />);
    expect(await screen.findByText(COOKIES_BLOCKED_MESSAGE)).not.toBeNull();
  });

  it('shows the notice when document.cookie drops the probe cookie', async () => {
    Object.defineProperty(window.navigator, 'cookieEnabled', {
      value: true,
      configurable: true,
    });
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => '',
      set: () => {},
    });

    expect(areCookiesBlocked()).toBe(true);
    render(<CookiesBlockedNotice />);
    expect(await screen.findByText(COOKIES_BLOCKED_MESSAGE)).not.toBeNull();
  });
});
