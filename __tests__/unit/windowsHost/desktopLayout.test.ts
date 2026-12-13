import { clampSidebar, withTab, withoutTab, MAX_TABS, SIDEBAR_MAX, SIDEBAR_MIN } from '../../../src/windowsHost/desktopLayout';
import { menuPosition } from '../../../src/windowsHost/ContextMenu';

describe('Windows layout rules', () => {
  it('keeps the chat list between its limits', () => {
    expect(clampSidebar(50)).toBe(SIDEBAR_MIN);
    expect(clampSidebar(9999)).toBe(SIDEBAR_MAX);
    expect(clampSidebar(300.4)).toBe(300);
  });

  it('opens a tab once and drops the oldest past the limit', () => {
    expect(withTab(['a'], 'a')).toEqual(['a']);
    const many = Array.from({ length: MAX_TABS }, (_, i) => `c${i}`);
    expect(withTab(many, 'new')).toEqual([...many.slice(1), 'new']);
  });

  it('shows the right neighbour after closing the active tab', () => {
    expect(withoutTab(['a', 'b', 'c'], 'b', 'b')).toEqual({ tabs: ['a', 'c'], next: 'c' });
    expect(withoutTab(['a', 'b'], 'b', 'b')).toEqual({ tabs: ['a'], next: 'a' });
    expect(withoutTab(['a', 'b'], 'a', 'b')).toEqual({ tabs: ['b'], next: 'b' });
    expect(withoutTab(['a'], 'a', 'a')).toEqual({ tabs: [], next: null });
  });

  it('keeps a right-click menu inside the window', () => {
    expect(menuPosition({ x: 990, y: 790 }, 3, { width: 1000, height: 800 })).toEqual({ left: 796, top: 680 });
    expect(menuPosition({ x: 10, y: 10 }, 3, { width: 1000, height: 800 })).toEqual({ left: 10, top: 10 });
  });
});
