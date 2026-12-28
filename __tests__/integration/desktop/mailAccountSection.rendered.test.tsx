/** Windows email account: test the proposed settings first, keep failures visible, and never leave the controls busy. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { MailAccountSection } from '../../../src/windowsHost/MailAccountSection';

const SAVED = {
  address: 'old@example.com', name: 'Old Name', imapHost: 'imap.gmail.com', imapPort: 993, imapSecure: true,
  smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpSecure: true,
};
type Handler = (req?: Record<string, unknown>) => unknown;
const globals = globalThis as { atlasHost?: { ext: jest.Mock } };

function installHost(handlers: Record<string, Handler>): jest.Mock {
  const ext = jest.fn(async (name: string, req?: Record<string, unknown>) => {
    const handler = handlers[name];
    if (!handler) throw new Error(`No host handler for ${name}`);
    return handler(req);
  });
  globals.atlasHost = { ext };
  return ext;
}

afterEach(() => { delete globals.atlasHost; });

describe('MailAccountSection', () => {
  it('reports a saved-account load error instead of showing an empty account', async () => {
    installHost({ 'mail:status': () => { throw new Error('Credential store is locked.'); } });
    const screen = render(<MailAccountSection />);
    await waitFor(() => expect(screen.getByTestId('mail-error').props.children).toMatch(/Could not load the saved email account: Credential store is locked\./));
  });

  it('tests the proposed settings first and does not save them when the connection fails', async () => {
    const calls: Array<{ name: string; req?: Record<string, unknown> }> = [];
    installHost({
      'mail:status': () => ({ configured: true, account: SAVED }),
      'mail:test': (req) => { calls.push({ name: 'mail:test', req }); throw new Error('IMAP login failed.'); },
      'mail:save': (req) => { calls.push({ name: 'mail:save', req }); return { ok: true }; },
    });
    const screen = render(<MailAccountSection />);
    await waitFor(() => expect(screen.getByTestId('mail-address').props.value).toBe('old@example.com'));

    fireEvent.changeText(screen.getByTestId('mail-imap-host'), 'bad.example.com');
    fireEvent.changeText(screen.getByTestId('mail-app-password'), 'new-app-password');
    fireEvent.press(screen.getByTestId('mail-test'));

    await waitFor(() => expect(screen.getByTestId('mail-error').props.children).toMatch(/IMAP login failed\./));
    expect(calls.filter((call) => call.name === 'mail:test')).toHaveLength(1);
    expect(calls.find((call) => call.name === 'mail:test')?.req).toMatchObject({
      address: 'old@example.com', imapHost: 'bad.example.com', password: 'new-app-password',
    });
    expect(calls.some((call) => call.name === 'mail:save')).toBe(false);
    expect(screen.getByTestId('mail-app-password').props.value).toBe('new-app-password');
    expect(screen.getByTestId('mail-test').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByTestId('mail-save').props.accessibilityState.disabled).toBe(false);
  });

  it('clears busy after a failed credential-store write during Test, then commits on retry without leaving the page', async () => {
    const calls: string[] = [];
    let saveAttempts = 0;
    installHost({
      'mail:status': () => { calls.push('mail:status'); return { configured: true, account: SAVED }; },
      'mail:test': () => { calls.push('mail:test'); return { messages: 4, unseen: 2 }; },
      'mail:save': () => {
        calls.push('mail:save');
        saveAttempts += 1;
        if (saveAttempts === 1) throw new Error('Credential store is locked.');
        return { ok: true };
      },
    });
    const screen = render(<MailAccountSection />);
    await waitFor(() => expect(screen.getByTestId('mail-address').props.value).toBe('old@example.com'));

    fireEvent.press(screen.getByTestId('mail-test'));
    await waitFor(() => expect(screen.getByTestId('mail-error').props.children).toMatch(/Credential store is locked\./));
    expect(screen.getByTestId('mail-test').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByTestId('mail-save').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByTestId('mail-test')).toBeTruthy();

    fireEvent.press(screen.getByTestId('mail-test'));
    await waitFor(() => expect(screen.getByTestId('mail-message').props.children).toMatch(/Connected\. INBOX has 4 messages, 2 unread\./));
    expect(saveAttempts).toBe(2);
    expect(calls.indexOf('mail:test')).toBeLessThan(calls.indexOf('mail:save'));
    expect(screen.getByTestId('mail-test').props.accessibilityState.disabled).toBe(false);
  });

  it('saves the account with the Save button and clears the busy state', async () => {
    const calls: string[] = [];
    installHost({
      'mail:status': () => ({ configured: false }),
      'mail:save': (req) => { calls.push('mail:save'); expect(req).toMatchObject({ address: 'me@example.com', password: 'app-pass' }); return { ok: true }; },
    });
    const screen = render(<MailAccountSection />);
    fireEvent.changeText(screen.getByTestId('mail-preset-custom'), '');
    fireEvent.press(screen.getByTestId('mail-preset-custom'));
    fireEvent.changeText(screen.getByTestId('mail-address'), 'me@example.com');
    fireEvent.changeText(screen.getByTestId('mail-imap-host'), 'imap.example.com');
    fireEvent.changeText(screen.getByTestId('mail-smtp-host'), 'smtp.example.com');
    fireEvent.changeText(screen.getByTestId('mail-app-password'), 'app-pass');
    fireEvent.press(screen.getByTestId('mail-save'));
    await waitFor(() => expect(screen.getByTestId('mail-message').props.children).toBe('Saved on this PC.'));
    expect(calls).toEqual(['mail:save']);
    expect(screen.getByTestId('mail-save').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByTestId('mail-app-password').props.value).toBe('');
  });
});
