import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { TelegramScreen } from '../../src/messaging/TelegramScreen';
import { useTelegram } from '../../src/messaging/telegramStore';
import { runTelegramLoop } from '../../src/messaging/telegramLoop';
import { askRemotely } from '../../src/messaging/remoteApprovals';

jest.mock('../../src/messaging/telegramToken', () => ({
  saveTelegramToken: jest.fn(async () => undefined),
  loadTelegramToken: jest.fn(async () => 'TOKEN'),
  looksLikeBotToken: jest.requireActual('../../src/messaging/telegramToken').looksLikeBotToken,
}));

const TOKEN = '123456789:AAH-abcdefghijklmnopqrstuvwxyz_0123';
const reset = () => useTelegram.setState({ enabled: false, botName: null, chatId: null, chatName: null, pairing: null, offset: 0, status: '', answer: true, approvals: true, alwaysOn: false });

describe('Telegram screen', () => {
  beforeEach(reset);
  afterEach(() => { (global as any).fetch = undefined; });

  it('checks the token with Telegram, then makes a pairing code', async () => {
    (global as any).fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, result: { id: 1, username: 'jordan_atlas_bot' } }) }));
    const screen = render(<TelegramScreen />);
    fireEvent.changeText(screen.getByTestId('telegram-token'), TOKEN);
    await act(async () => { fireEvent.press(screen.getByTestId('telegram-save')); });
    await waitFor(() => expect(screen.getByTestId('telegram-bot').props.children.join('')).toBe('Your bot: @jordan_atlas_bot'));
    fireEvent.press(screen.getByTestId('telegram-pair'));
    expect(screen.getByTestId('telegram-code').props.children.join('')).toMatch(/^\/start [A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(screen.getByText(/WhatsApp only offers bots to registered businesses/)).toBeTruthy();
  });

  it('offers always on in the background with a clear warning', async () => {
    const screen = render(<TelegramScreen />);
    expect(screen.queryByTestId('telegram-always-on-warning')).toBeNull();
    await act(async () => { fireEvent(screen.getByTestId('telegram-always-on'), 'valueChange', true); });
    expect(useTelegram.getState().alwaysOn).toBe(true);
    expect(screen.getByTestId('telegram-always-on-warning').props.children).toMatch(/uses more battery and data/);
    await act(async () => { fireEvent(screen.getByTestId('telegram-always-on'), 'valueChange', false); });
    expect(screen.queryByTestId('telegram-always-on-warning')).toBeNull();
  });

  it('turns down text that is not a bot token', () => {
    const screen = render(<TelegramScreen />);
    fireEvent.changeText(screen.getByTestId('telegram-token'), 'hello');
    fireEvent.press(screen.getByTestId('telegram-save'));
    expect(screen.getByTestId('telegram-note').props.children).toMatch(/does not look like a bot token/);
  });
});

describe('the Telegram loop', () => {
  beforeEach(reset);

  it('reads updates, moves past each one, and offers approvals while it runs', async () => {
    useTelegram.setState({ enabled: true, chatId: 7 });
    const stop = new AbortController();
    const calls: string[] = [];
    let asked = false;
    const fetcher = jest.fn(async (url: string) => {
      calls.push(url.split('?')[0].split('/').pop()!);
      if (url.includes('getUpdates')) {
        if (calls.filter((c) => c === 'getUpdates').length > 1) { stop.abort(); return { ok: true, status: 200, json: async () => ({ ok: true, result: [] }) }; }
        return { ok: true, status: 200, json: async () => ({ ok: true, result: [{ update_id: 50, message: { message_id: 1, chat: { id: 7, type: 'private' }, text: '/help' } }] }) };
      }
      // Offer one approval while the loop runs. The approval's own sendMessage must not offer another (that recursed).
      if (!asked) { asked = true; expect(askRemotely('Run?', 'ls', 'Run')).not.toBeNull(); }
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 3 } }) };
    });
    await runTelegramLoop({ token: TOKEN, fetcher, offGrid: () => false, signal: stop.signal, wait: async () => undefined });
    expect(useTelegram.getState().offset).toBe(51);
    expect(calls).toContain('sendMessage');
    expect(askRemotely('Run?', 'ls', 'Run')).toBeNull(); // the loop stopped, so nothing is sent to the phone
  });

  it('waits in the background unless always on is switched on', async () => {
    useTelegram.setState({ enabled: true, chatId: 7, alwaysOn: false });
    const stop = new AbortController();
    let waits = 0;
    const fetcher = jest.fn();
    const wait = async () => { waits += 1; if (waits >= 2) stop.abort(); };
    await runTelegramLoop({ token: TOKEN, fetcher: fetcher as any, offGrid: () => false, signal: stop.signal, wait, shouldPause: () => true });
    expect(fetcher).not.toHaveBeenCalled();
    expect(waits).toBe(2);
    expect(useTelegram.getState().status).toMatch(/background/);
  });

  it('stops at once when it is turned off during a pause', async () => {
    useTelegram.setState({ enabled: true, chatId: 7, alwaysOn: false });
    const stop = new AbortController();
    const loop = runTelegramLoop({ token: TOKEN, fetcher: jest.fn() as any, offGrid: () => false, signal: stop.signal, wait: () => new Promise(() => undefined), shouldPause: () => true });
    await new Promise((r) => setTimeout(r, 0));
    stop.abort();
    await expect(loop).resolves.toBeUndefined();
    expect(useTelegram.getState().status).toMatch(/background/);
  });
});
