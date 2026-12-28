import { WINDOWS_SCREEN_CONTRACTS, desktopViewport, windowsContract } from '../../../src/design/windowsScreenContract';
import { BREAKPOINTS, SIZES } from '../../../src/design/tokens';

describe('Phase 3 Windows desktop screen contract', () => {
  it('lists seven main screens with a purpose, panes, narrow-window controls and a route', () => {
    expect(WINDOWS_SCREEN_CONTRACTS.map((s) => s.id)).toEqual(['home', 'chats', 'projects', 'agents', 'artifacts', 'tools', 'settings']);
    const routes = new Set(WINDOWS_SCREEN_CONTRACTS.map((s) => s.route));
    expect(routes.size).toBe(7);
    for (const screen of WINDOWS_SCREEN_CONTRACTS) {
      expect(screen.purpose.length).toBeGreaterThan(10);
      expect(screen.panes.length).toBeGreaterThanOrEqual(2);
      expect(screen.keeps.length).toBeGreaterThanOrEqual(3);
      expect(screen.inspectorBreakpoint).toBe(BREAKPOINTS.large);
    }
    expect(windowsContract('chats')?.keeps).toContain('Overflow menu');
    expect(windowsContract('missing')).toBeUndefined();
  });

  it('applies the 1440, 1024 and 800 viewport rules', () => {
    const wide = desktopViewport(1440, 900, true);
    expect(wide.inspectorVisible).toBe(true);
    expect(wide.plan.navWidth).toBe(240);
    expect(wide.plan.panes[1].width).toBe(SIZES.inspector.default);
    expect(wide.plan.panes[0].width).toBeGreaterThanOrEqual(wide.minMainWidth);
    expect(wide.overflowMenus).toBe(false);

    const medium = desktopViewport(1024, 768, true);
    expect(medium.inspectorVisible).toBe(false);
    expect(medium.sidebarCollapsed).toBe(false);
    expect(medium.overflowMenus).toBe(false);
    expect(medium.plan.panes[0].width).toBe(1024 - 240);

    const narrow = desktopViewport(800, 600, true);
    expect(narrow.sidebarCollapsed).toBe(true);
    expect(narrow.inspectorVisible).toBe(false);
    expect(narrow.overflowMenus).toBe(true);
    expect(narrow.plan.panes[0].width).toBe(800 - SIZES.rail);
  });
});
