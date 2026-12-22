/** Mode words follow the build: a phone never promises "this computer", Windows gets the computer set, and coding chats ask for code in the composer. */
import { codingModeSummary, codingModeBannerNote, codingHelpBody } from '../../../src/coding/codingModeCopy';
import { composerPlaceholder, getPlaceholderText } from '../../../src/screens/ChatScreen/types';
import { agentModeSummary, agentModeBannerNote, agentModeShort, agentHelpBody, browserHelpBody } from '../../../src/assistant/agentModeCopy';

describe('mode copy follows the build', () => {
  it('Coding mode says what the Coder does on a phone and on Windows', () => {
    expect(codingModeSummary()).toMatch(/Coder/);
    expect(codingModeBannerNote('android')).not.toMatch(/PowerShell|project folder/i);
    expect(codingModeBannerNote('android')).toMatch(/sandbox/);
    expect(codingModeBannerNote('windows')).toMatch(/project folder/i);
    expect(codingHelpBody('android')).toMatch(/sandbox/);
    expect(codingHelpBody('windows')).toMatch(/work folder/);
  });

  it('Agent mode never promises this computer on a phone or the web', () => {
    const phone = [agentModeSummary('android'), agentModeBannerNote('android'), agentModeShort('android'), browserHelpBody('android')];
    for (const text of phone) expect(text).not.toMatch(/this computer|desktop apps|PowerShell/i);
    expect(agentHelpBody('android')).toMatch(/does not control desktop apps/);
    expect(agentHelpBody('android')).not.toMatch(/this computer|PowerShell/i);
    expect(agentModeSummary('windows')).toMatch(/computer/i);
    expect(agentModeBannerNote('windows')).toMatch(/computer/i);
    expect(agentHelpBody('windows')).toMatch(/PowerShell/);
  });

  it('the composer placeholder names the task for a coding chat and keeps the rest', () => {
    const text = { hasModel: true, isModelLoading: false, supportsVision: false };
    expect(composerPlaceholder(false, true, text)).toBe('Describe what to build or fix…');
    expect(composerPlaceholder(false, true, { ...text, supportsVision: true })).toBe('Describe what to build or fix…');
    expect(composerPlaceholder(false, false, text)).toBe('Type a message…');
    expect(composerPlaceholder(true, true, text)).toBe('Incognito chat · nothing is saved');
    expect(composerPlaceholder(false, true, { ...text, hasModel: false })).toBe('Load a model to use chat');
    expect(getPlaceholderText(text)).toBe('Type a message…');
  });
});
