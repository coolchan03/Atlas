import fs from 'fs';
import path from 'path';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';
import { APP_UTILITIES } from '../../../src/toolsLibrary/appUtilities';
import { BROWSER_CHAT_TOOLS, TOOL_SCREENS, scopedToolsForTool } from '../../../src/toolsLibrary/useToolsLibrary';
import { KIND_LABELS } from '../../../src/toolsLibrary/catalog';

const ids = new Set(AVAILABLE_TOOLS.map((tool) => tool.id));
const srcRoot = path.join(__dirname, '../../../src');

function appRoutes(): Set<string> {
  const types = fs.readFileSync(path.join(srcRoot, 'navigation/types.ts'), 'utf8');
  const body = types.slice(types.indexOf('export type RootStackParamList = {'));
  const block = body.slice(0, body.indexOf('\n};'));
  const routes = new Set([...block.matchAll(/^ {2}([A-Z]\w+)\??:/gm)].map((match) => match[1]));
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name)) {
        for (const match of fs.readFileSync(full, 'utf8').matchAll(/registerScreen\(\{ *name: *'(\w+)'/g)) routes.add(match[1]);
      }
    }
  };
  walk(srcRoot);
  return routes;
}

describe('tools library screens and chat scopes', () => {
  it('maps only real AI tools to screens that exist', () => {
    const routes = appRoutes();
    for (const utility of APP_UTILITIES) expect(routes.has(utility.route)).toBe(true);
    for (const [toolId, [route]] of Object.entries(TOOL_SCREENS)) {
      expect(ids.has(toolId)).toBe(true);
      expect(routes.has(route)).toBe(true);
    }
  });

  it('opens browser tools on the Browser screen and gives a browser chat the whole browser set', () => {
    for (const toolId of BROWSER_CHAT_TOOLS) {
      expect(TOOL_SCREENS[toolId]?.[0]).toBe('Browser');
      expect(ids.has(toolId)).toBe(true);
    }
    expect(BROWSER_CHAT_TOOLS).toEqual(expect.arrayContaining(['browse_open', 'browse_read', 'browse_click_text', 'browse_fill', 'browse_wait']));
    const scoped = scopedToolsForTool('browse_click_text');
    expect(scoped).toEqual([...BROWSER_CHAT_TOOLS]);
    expect(scoped).toContain('browse_open');
    // A normal tool stays alone, so its chat is not slowed by extra tools.
    expect(scopedToolsForTool('calculator')).toEqual(['calculator']);
  });

  it('describes the drawing studio and science branches where people look for them', () => {
    expect(APP_UTILITIES.find((utility) => utility.route === 'PhotoEditor')?.description).toMatch(/Drawing studio.*shapes.*layers/i);
    expect(APP_UTILITIES.find((utility) => utility.route === 'AnalysisTools')?.description).toMatch(/astronomy.*biology.*meteorology.*earth science/i);
    expect(KIND_LABELS.background).toBe('AI Tool');
  });
});
