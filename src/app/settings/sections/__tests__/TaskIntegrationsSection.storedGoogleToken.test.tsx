/**
 * @jest-environment jsdom
 */
/**
 * Connecting another Google Tasks list on a LAN-only install (#1439). Google
 * refuses a private address as a sign-in redirect, so once a Google Tasks list
 * is connected, Connect must open the list picker with the stored token
 * instead of the browser sign-in, and only fall back to the sign-in when the
 * stored token cannot read Google Tasks.
 */
import React from 'react';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';

const toastMock = jest.fn();
jest.mock('@/components/ui/use-toast', () => ({ toast: (arg: unknown) => toastMock(arg) }));

const assignMock = jest.fn();
jest.mock('@/lib/utils/navigateTo', () => ({ navigateTo: (url: string) => assignMock(url) }));

jest.mock('@/components/providers/TimeFormatProvider', () => ({
  useDisplayTimestampFormat: () => ({ dateTime: () => '', date: () => '' }),
}));

let mockOrigin: string | null = 'http://192.168.77.10:3000';
jest.mock('@/lib/hooks/useOrigin', () => ({ useOrigin: () => mockOrigin }));

jest.mock('@/lib/hooks/useTaskLists', () => ({
  useTaskLists: () => ({
    lists: [
      { id: '11111111-1111-4111-8111-111111111111', name: 'Groceries', color: '#22C55E' },
      { id: '22222222-2222-4222-8222-222222222222', name: 'Garden jobs', color: '#3B82F6' },
    ],
    loading: false,
    createList: jest.fn(),
    updateList: jest.fn(),
    deleteList: jest.fn(),
  }),
}));

jest.mock('../integrations/shared/useOAuthConfigStatus', () => ({
  useOAuthConfigStatus: () => ({ google: true, microsoft: true }),
}));

let mockSources: Array<Record<string, unknown>> = [];
jest.mock('../integrations/useIntegrationSources', () => ({
  useIntegrationSources: () => ({
    sources: mockSources,
    loading: false,
    syncing: null,
    syncingAll: false,
    updatingSource: null,
    statusMessage: null,
    setStatusMessage: jest.fn(),
    showMsListModal: false,
    setShowMsListModal: jest.fn(),
    closeMsListModal: jest.fn(),
    msLists: [],
    loadingMsLists: false,
    finalizingConnection: false,
    isNewConnection: false,
    listSelectionProvider: 'google_tasks',
    showProviderPickerModal: false,
    setShowProviderPickerModal: jest.fn(),
    closeProviderPickerModal: jest.fn(),
    connectingEntityId: null,
    handleConnectProvider: jest.fn(),
    handleSelectMsList: jest.fn(),
    handleSyncAll: jest.fn(),
    handleSyncNow: jest.fn(),
    handleToggleSync: jest.fn(),
    handleDeleteSource: jest.fn(),
    fetchSources: jest.fn(),
    confirm: jest.fn(),
    confirmDialogProps: { open: false, title: '', description: '', onConfirm: jest.fn(), onCancel: jest.fn() },
  }),
}));

import { TaskIntegrationsSection } from '../TaskIntegrationsSection';

const SECOND_LIST = '22222222-2222-4222-8222-222222222222';
const PICKER_URL =
  `/settings?section=integrations&selectGoogleTasksList=true&taskListId=${SECOND_LIST}#google-tasks`;

const connectedGroceries = {
  id: 'src-1',
  provider: 'google_tasks',
  taskListId: '11111111-1111-4111-8111-111111111111',
  taskListName: 'Groceries',
  externalListId: 'ext-1',
  externalListName: 'Shopping',
  syncEnabled: true,
  lastSyncAt: null,
  lastSyncError: null,
};

let fetchMock: jest.Mock;

function respondWith(body: object) {
  fetchMock = jest.fn(() => Promise.resolve({ ok: true, json: async () => body } as Response));
  global.fetch = fetchMock as unknown as typeof fetch;
}

/** The Connect button on the "Garden jobs" row (Groceries is already connected). */
function connectButtonForSecondList() {
  const row = screen.getByText('Garden jobs').closest('div.flex.items-center.justify-between') as HTMLElement;
  return Array.from(row.querySelectorAll('button')).find((b) =>
    /Connect|Not from this address/.test(b.textContent ?? ''),
  )!;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOrigin = 'http://192.168.77.10:3000';
  mockSources = [connectedGroceries];
});

describe('Google Tasks Connect with a stored token (#1439)', () => {
  it('on a LAN address, opens the list picker with the stored token, no browser sign-in', async () => {
    respondWith({ usable: true, pickerUrl: PICKER_URL });
    render(<TaskIntegrationsSection embedded providerFilter="google_tasks" />);

    const button = connectButtonForSecondList();
    expect(button.textContent).toContain('Connect');
    expect((button as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button);

    await waitFor(() => expect(assignMock).toHaveBeenCalledWith(PICKER_URL));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/task-sources/google-stored-token',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ taskListId: SECOND_LIST }) }),
    );
    expect(assignMock).not.toHaveBeenCalledWith(expect.stringContaining('/api/auth/google-tasks'));
  });

  it('on a public address, still prefers the stored token over the sign-in', async () => {
    mockOrigin = 'https://prism.example.com';
    respondWith({ usable: true, pickerUrl: PICKER_URL });
    render(<TaskIntegrationsSection embedded providerFilter="google_tasks" />);

    fireEvent.click(connectButtonForSecondList());
    await waitFor(() => expect(assignMock).toHaveBeenCalledWith(PICKER_URL));
    expect(assignMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the browser sign-in when the stored token lacks the Tasks scope', async () => {
    mockOrigin = 'https://prism.example.com';
    respondWith({ usable: false, reason: 'no_tasks_scope' });
    render(<TaskIntegrationsSection embedded providerFilter="google_tasks" />);

    fireEvent.click(connectButtonForSecondList());
    await waitFor(() =>
      expect(assignMock).toHaveBeenCalledWith(
        `/api/auth/google-tasks?taskListId=${SECOND_LIST}&returnSection=integrations`,
      ),
    );
  });

  it('on a LAN address with a token lacking the Tasks scope, explains instead of starting a sign-in that cannot work', async () => {
    respondWith({ usable: false, reason: 'no_tasks_scope' });
    render(<TaskIntegrationsSection embedded providerFilter="google_tasks" />);

    fireEvent.click(connectButtonForSecondList());
    await waitFor(() => expect(toastMock).toHaveBeenCalled());
    expect(toastMock.mock.calls[0][0]).toEqual(expect.objectContaining({ title: 'Google needs a new token' }));
    expect(assignMock).not.toHaveBeenCalled();
  });

  it('on a LAN address, when another parent connected Google, says so rather than blaming the token', async () => {
    respondWith({ usable: false, reason: 'no_stored_token' });
    render(<TaskIntegrationsSection embedded providerFilter="google_tasks" />);

    fireEvent.click(connectButtonForSecondList());
    await waitFor(() => expect(toastMock).toHaveBeenCalled());
    expect(toastMock.mock.calls[0][0]).toEqual(expect.objectContaining({ title: 'Your Google account is not connected' }));
    expect(assignMock).not.toHaveBeenCalled();
  });

  it('on a LAN address with no Google Tasks list connected yet, still says "Not from this address"', () => {
    mockSources = [];
    respondWith({ usable: false, reason: 'no_stored_token' });
    render(<TaskIntegrationsSection embedded providerFilter="google_tasks" />);

    const button = connectButtonForSecondList();
    expect(button.textContent).toContain('Not from this address');
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
