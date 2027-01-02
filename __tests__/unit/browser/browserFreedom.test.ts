/**
 * Agent-browser style freedom: find and press a control by its words, fill a field by label, and wait for a page.
 * These tests check the page commands, tool specs, policies and platform lists stay connected.
 */
import { pageScript } from '../../../src/services/browser/pageScript';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';
import { AGENT_MODE_TOOL_IDS, TOOL_GROUPS, toolsForConversation } from '../../../src/services/tools/chatTools';
import { BROWSER_TOOL_IDS, agentModeToolsFor } from '../../../src/assistant/agentModeCopy';
import { classifyTool, needsApproval } from '../../../src/services/tools/toolPolicy';
import { callReturnsUntrustedText } from '../../../src/services/tools/untrustedContent';
import { toolManifest } from '../../../src/platform/toolAvailability';
import { toolAllowedByPreset } from '../../../src/projects/toolPreset';

const NEW_TOOLS = ['browse_click_text', 'browse_fill', 'browse_wait'] as const;

describe('new browser page commands', () => {
  it('find_all ranks matching controls by label and keeps IDs, with no click or type inside it', () => {
    const script = pageScript('t1', { op: 'find_all', text: 'Sign in' }, { epoch: 3 });
    expect(script).toContain('var OP = "find_all"');
    expect(script).toContain('var EPOCH = 3');
    expect(script).toContain('var want = clean("Sign in", 160)');
    expect(script).toContain('matches: matches');
    expect(script).toContain('totalMatches: total');
    expect(script).toContain('exact.concat(starts, partial)');
    expect(script).not.toContain('el.click()');
    expect(script).not.toContain('setter.set');
  });

  it('find_all filters by kind when one is given and escapes the words', () => {
    const script = pageScript('t2', { op: 'find_all', text: 'a"b</script>\u2028c', kind: 'field' });
    expect(script).toContain('var wantKind = "field"');
    expect(script).toContain('a\\"b');
    expect(script).toContain('\\u2028');
    expect(script).not.toContain('\u2028');
  });

  it('wait polls for words and part of the address inside the page, bounded, and never clicks', () => {
    const script = pageScript('t3', { op: 'wait', text: 'Dashboard', urlContains: '/app', timeoutMs: 5000 });
    expect(script).toContain('var OP = "wait"');
    expect(script).toContain('var wantText = clean("Dashboard", 240)');
    expect(script).toContain('var wantUrl = "/app"');
    expect(script).toContain('waitDeadline = waitStart + 5000');
    expect(script).toContain('setInterval');
    expect(script).toContain('clearInterval');
    expect(script).toContain('found: false');
    expect(script).not.toContain('el.click()');
    expect(script).not.toContain('HTMLInputElement');
  });
});

describe('new browser tools are wired to every list and gate', () => {
  it('every new tool has a spec that needs the in-app WebView and a manifest entry', () => {
    for (const id of NEW_TOOLS) {
      const tool = AVAILABLE_TOOLS.find((entry) => entry.id === id);
      expect(tool).toBeTruthy();
      expect(tool?.needsWebView).toBe(true);
      expect(toolManifest(id)).toBeTruthy();
      expect(BROWSER_TOOL_IDS).toContain(id);
      expect(AGENT_MODE_TOOL_IDS).toContain(id);
      expect(TOOL_GROUPS.find((group) => group.id === 'agent')?.tools).toContain(id);
    }
    const click = AVAILABLE_TOOLS.find((entry) => entry.id === 'browse_click_text');
    expect(click?.parameters.text?.required).toBe(true);
    const fill = AVAILABLE_TOOLS.find((entry) => entry.id === 'browse_fill');
    expect(fill?.parameters.label?.required).toBe(true);
    expect(fill?.parameters.text?.required).toBe(true);
    const wait = AVAILABLE_TOOLS.find((entry) => entry.id === 'browse_wait');
    expect(Object.keys(wait?.parameters ?? {}).sort()).toEqual(['text', 'timeout_ms', 'url_contains']);
  });

  it('presses and fills still ask the person, waits are a free page read, and no result adds page text', () => {
    expect(classifyTool('browse_click_text')).toBe('send');
    expect(classifyTool('browse_fill')).toBe('send');
    expect(needsApproval(classifyTool('browse_click_text'))).toBe(true);
    expect(needsApproval(classifyTool('browse_fill'))).toBe(true);
    expect(classifyTool('browse_wait')).toBe('network');
    expect(needsApproval(classifyTool('browse_wait'))).toBe(false);
    // browse_wait looks like a network read by risk class, but it only returns a found/not-found status: no page text.
    expect(callReturnsUntrustedText('browse_wait', {}, 'network')).toBe(false);
    // A read of the actual page still counts as outside text.
    expect(callReturnsUntrustedText('browse_read', {}, 'network')).toBe(true);
    for (const id of NEW_TOOLS) {
      expect(callReturnsUntrustedText(id, {}, classifyTool(id))).toBe(false);
    }
    for (const id of NEW_TOOLS) {
      expect(toolAllowedByPreset(id, 'read')).toBe(false);
      expect(toolAllowedByPreset(id, 'draft')).toBe(false);
      expect(toolAllowedByPreset(id, 'act')).toBe(true);
    }
  });

  it('Android and Windows agent chats get the new tools; the plain web build never does', () => {
    const android = agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'android');
    const web = agentModeToolsFor(AGENT_MODE_TOOL_IDS, 'web');
    for (const id of NEW_TOOLS) {
      expect(android).toContain(id);
      expect(web).not.toContain(id);
    }
    // A regular chat does not get browser tools unless the person turns them on.
    expect(toolsForConversation({ enabledTools: [] })).not.toContain('browse_click_text');
  });
});
