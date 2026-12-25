/** Telegram stays clearly conversational with no tools (audit C13). */
import { TELEGRAM_ASK_SYSTEM, TELEGRAM_BACKGROUND, TELEGRAM_TOOL_LIMITATION, TELEGRAM_TOOL_SCOPE, telegramMessageNeedsTools } from '../../../src/messaging/telegramLoop';

describe('Telegram scope', () => {
  it('declares conversational scope and app-open background limits', () => {
    expect(TELEGRAM_TOOL_SCOPE).toBe('conversational');
    expect(TELEGRAM_BACKGROUND).toBe('app-open-or-always-on');
  });

  it('tells the answering model that no tools run from Telegram and names the computer for real tasks', () => {
    expect(TELEGRAM_ASK_SYSTEM).toMatch(/cannot use tools from here/i);
    expect(TELEGRAM_ASK_SYSTEM).toMatch(/use Atlantis on the computer/i);
    expect(TELEGRAM_ASK_SYSTEM).toMatch(/No files, commands, web search, browser, calendar or other tools run from Telegram/);
    expect(TELEGRAM_ASK_SYSTEM).not.toMatch(/use the (file|shell|browser|web_search) tool/i);
    expect(TELEGRAM_ASK_SYSTEM).not.toMatch(/remote (terminal|control)/i);
    expect(TELEGRAM_TOOL_LIMITATION).toMatch(/plain text only/);
  });

  it('detects messages that clearly ask for computer tools without blocking normal chat (N13)', () => {
    expect(telegramMessageNeedsTools('run this command in the shell')).toBe(true);
    expect(telegramMessageNeedsTools('read the file notes.txt')).toBe(true);
    expect(telegramMessageNeedsTools('search the web for the weather')).toBe(true);
    expect(telegramMessageNeedsTools('send an email to my boss')).toBe(true);
    expect(telegramMessageNeedsTools('plan my week')).toBe(false);
    expect(telegramMessageNeedsTools('what is a good dinner idea?')).toBe(false);
  });
});
