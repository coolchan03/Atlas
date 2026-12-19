/**
 * A project can override the normal chat settings. Real prompt builder, real agent overrides and real completion params;
 * nothing is faked. A book project set to Detailed + Auto must win over global short answers and a terse agent.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const { useAppStore } = require('../../../src/stores/appStore');
  const { useAgentStore, activeAgentOverrides } = require('../../../src/stores/agentStore');
  const { resolveAgentPrompt } = require('../../../src/services/agentPrompt');
  const { buildCompletionParams } = require('../../../src/services/llmHelpers');
  return { useProjectStore, useChatStore, useAppStore, useAgentStore, activeAgentOverrides, resolveAgentPrompt, buildCompletionParams };
}
const project = (id: string, extra: object) => ({ id, name: id, description: '', systemPrompt: '', createdAt: 'x', updatedAt: 'x', ...extra });

describe('project chat setting overrides, in the app', () => {
  it('replaces a global Brief answer style with the project style, and leaves other chats alone', () => {
    const { useProjectStore, useChatStore, useAppStore, resolveAgentPrompt } = setup();
    useAppStore.getState().updateSettings({ aiStyle: { length: 'brief' } });
    useProjectStore.setState({ projects: [
      project('book', { chatOverrides: { answerStyle: 'detailed' } }),
      project('quiet', { chatOverrides: { answerStyle: 'balanced' } }),
      project('plain', {}),
    ] });

    useChatStore.getState().createConversation('m', 'Book', 'book');
    const bookPrompt = resolveAgentPrompt('Help me write chapter one.', 'Base prompt.');
    expect(bookPrompt).toContain('Give thorough answers');
    expect(bookPrompt).not.toContain('Keep answers short');

    useChatStore.getState().createConversation('m', 'Quiet', 'quiet');
    const quietPrompt = resolveAgentPrompt('Hello', 'Base prompt.');
    expect(quietPrompt).not.toContain('Keep answers short');
    expect(quietPrompt).not.toContain('Give thorough answers');

    useChatStore.getState().createConversation('m', 'Plain', 'plain');
    expect(resolveAgentPrompt('Hello', 'Base prompt.')).toContain('Keep answers short');
  });

  it('overrides the reply length and temperature for chats in the project, even over a terse agent and a manual short setting', () => {
    const { useProjectStore, useChatStore, useAppStore, useAgentStore, activeAgentOverrides, buildCompletionParams } = setup();
    useAppStore.getState().updateSettings({ maxTokensMode: 'manual', maxTokens: 512, temperature: 0.1 });
    const terse = { id: 'terse', name: 'Terse', description: '', systemPrompt: 'Be brief.', maxTokens: 64, temperature: 0.2 };
    useAgentStore.setState({ agents: [...useAgentStore.getState().agents, terse], activeAgentId: null });
    useProjectStore.setState({ projects: [
      project('book', { defaultAgentId: 'terse', answerLength: 'short', chatOverrides: { replyLength: 'auto', temperature: 0.9 } }),
      project('short', { chatOverrides: { replyLength: 1024, temperature: 0.5 } }),
    ] });

    useChatStore.getState().createConversation('m', 'Book', 'book');
    const ov = activeAgentOverrides();
    expect(ov.maxTokens).toBe(8192); // Auto gives the reply as much room as the memory window allows
    expect(ov.temperature).toBe(0.9);
    const settings = useAppStore.getState().settings;
    const params = buildCompletionParams(settings, { contextLength: 4096 });
    expect(params.n_predict).toBe(Math.floor(4096 * 0.4));
    expect(params.temperature).toBe(0.9);

    useChatStore.getState().createConversation('m', 'Short', 'short');
    expect(activeAgentOverrides().maxTokens).toBe(1024); // wins over the manual 512 and the agent's 64
    expect(activeAgentOverrides().temperature).toBe(0.5);
    expect(buildCompletionParams(settings, { contextLength: 16384 }).n_predict).toBe(1024);

    useChatStore.getState().createConversation('m', 'Plain');
    expect(activeAgentOverrides()).toEqual({}); // a chat outside a project keeps normal settings
  });

  it('keeps the existing short-answer project cap when no reply length override is set', () => {
    const { useProjectStore, useChatStore, activeAgentOverrides } = setup();
    useProjectStore.setState({ projects: [project('p', { answerLength: 'short' })] });
    useChatStore.getState().createConversation('m', 'P', 'p');
    expect(activeAgentOverrides().maxTokens).toBe(256);
  });

  it('keeps the low-battery cap below a project reply length override', () => {
    const { useProjectStore, useChatStore, activeAgentOverrides } = setup();
    const { useLowPower } = require('../../../src/atlasTools/lowPowerState');
    useLowPower.setState({ enabled: true, active: true, maxTokens: 160 });
    useProjectStore.setState({ projects: [project('book', { chatOverrides: { replyLength: 8192 } })] });
    useChatStore.getState().createConversation('m', 'Book', 'book');
    expect(activeAgentOverrides().maxTokens).toBe(160);
  });
});
