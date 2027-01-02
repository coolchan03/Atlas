import { AREAS, areaFor } from '../../../src/connect/screenLinks';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';

const ids = new Set(AVAILABLE_TOOLS.map((tool) => tool.id));

describe('browser screen connection', () => {
  it('starts a browser chat with the browser agent tools, not only research tools', () => {
    const area = areaFor('Browser');
    expect(area).toBeDefined();
    expect(area!.tools).toEqual(expect.arrayContaining(['browse_open', 'browse_read', 'browse_click', 'browse_click_text', 'browse_fill', 'browse_wait']));
    expect(area!.tools).not.toContain('web_search');
    for (const tool of area!.tools) expect(ids.has(tool)).toBe(true);
    expect(area!.related.map(([route]) => route)).toEqual(expect.arrayContaining(['Search', 'QuickAnswer', 'Watchers']));
  });

  it('lists the Browser screen in exactly one area', () => {
    const owners = AREAS.filter(([routes]) => routes.includes('Browser'));
    expect(owners).toHaveLength(1);
    expect(owners[0][1]).toBe(areaFor('Browser'));
  });

  it('keeps every connected tool in the registry', () => {
    for (const [, area] of AREAS) {
      expect(area.tools.filter((tool) => !ids.has(tool))).toEqual([]);
    }
  });
});
