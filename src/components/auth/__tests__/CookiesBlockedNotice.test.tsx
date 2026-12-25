/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import { CookiesBlockedNotice } from '../CookiesBlockedNotice';

const MESSAGE = /This browser is blocking cookies/;

describe('CookiesBlockedNotice (#1641)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('says nothing when cookies work, and leaves no cookie behind', () => {
    render(<CookiesBlockedNotice />);

    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.cookie).not.toContain('prism-cookie-probe');
  });

  it('shows the message when the browser reports cookies are off', () => {
    jest.spyOn(navigator, 'cookieEnabled', 'get').mockReturnValue(false);

    render(<CookiesBlockedNotice />);

    expect(screen.getByRole('alert').textContent).toMatch(MESSAGE);
  });

  it('shows the message when a written cookie is silently dropped', () => {
    jest.spyOn(document, 'cookie', 'set').mockImplementation(() => {});

    render(<CookiesBlockedNotice />);

    expect(screen.getByRole('alert').textContent).toMatch(MESSAGE);
  });
});
