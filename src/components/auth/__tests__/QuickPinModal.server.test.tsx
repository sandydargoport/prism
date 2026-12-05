/**
 * @jest-environment node
 */

/**
 * The sign-in page renders the PIN box already open. The box draws into
 * document.body, which a server render does not have, so the page's server
 * render failed every time and the browser had to draw it from scratch. It
 * now renders nothing on the server and opens once the page is in the browser.
 */
import React from 'react';
import { renderToString } from 'react-dom/server';

jest.mock('@/components/providers', () => ({
  useFamily: () => ({ loading: false, members: [{ id: 'm1', loginIndex: 0, name: 'Alex', color: '#3b82f6', role: 'parent', pinLength: 4 }] }),
}));

import { QuickPinModal } from '../QuickPinModal';

describe('QuickPinModal on the server', () => {
  it('renders an open box to nothing instead of throwing', () => {
    expect(typeof document).toBe('undefined');
    const html = renderToString(
      <QuickPinModal open onOpenChange={() => {}} title="Sign in" description="This display requires a sign-in." onAuthenticated={() => {}} />,
    );
    expect(html).toBe('');
  });
});
