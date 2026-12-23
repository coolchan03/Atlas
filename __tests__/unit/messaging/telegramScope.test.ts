/** Telegram stays clearly conversational with no tools (audit C13). */
import { TELEGRAM_ASK_SYSTEM, TELEGRAM_BACKGROUND, TELEGRAM_TOOL_SCOPE } from '../../../src/messaging/telegramLoop';

describe('Telegram scope', () => {
  it('declares conversational scope and app-open background limits', () => {
    expect(TELEGRAM_TOOL_SCOPE).toBe('conversational');
    expect(TELEGRAM_BACKGROUND).toBe('app-open-or-always-on');
  });

  it('tells the answering model that no tools run from Telegram and names the computer for real tasks', () => {
    expect(TELEGRAM_ASK_SYSTEM).toMatch(/cannot use tools from here/i);
    expect(TELEGRAM_ASK_SYSTEM).toMatch(/say what to do on the computer/i);
    expect(TELEGRAM_ASK_SYSTEM).not.toMatch(/use the (file|shell|browser|web_search) tool/i);
  });
});
