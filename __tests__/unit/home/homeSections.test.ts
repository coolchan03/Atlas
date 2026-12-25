import {
  HOME_LAYOUT_VERSION, HOME_SECTIONS, arrangeAllHomeSections, arrangeHomeSections, dismissHomeReviewNotice,
  hiddenHomeSections, migrateHomeLayout, moveHomeSection, moveHomeSectionTo, setHomeSectionShown, useHomeLayout,
} from '../../../src/screens/HomeScreen/homeSections';
import { homeKindLabel, homeTileKind } from '../../../src/screens/HomeScreen/homeTaxonomy';

const defaults = HOME_SECTIONS.map((s) => s.id);

describe('Home section layout (NBUG-05)', () => {
  beforeEach(() => useHomeLayout.setState({ layout: {}, previous: null }));

  it('keeps defaults and stores missing new sections deterministically after their default neighbour', () => {
    expect(arrangeHomeSections()).toEqual(defaults);
    expect(arrangeAllHomeSections()).toEqual(defaults);
    const order = arrangeHomeSections({ order: ['models', 'chats'] });
    expect(order.slice(0, 3)).toEqual(['models', 'chats', 'tasks']);
    expect(order).toHaveLength(HOME_SECTIONS.length);
  });

  it('moves a visible section exactly one visible place and skips hidden neighbours', () => {
    const hiddenTasks = setHomeSectionShown({}, 'tasks', false);
    expect(arrangeHomeSections(hiddenTasks).slice(0, 3)).toEqual(['models', 'chats', 'pinned']);
    expect(hiddenHomeSections(hiddenTasks)).toEqual(['tasks']);
    const moved = moveHomeSection(hiddenTasks, 'pinned', -1);
    expect(arrangeHomeSections(moved).slice(0, 3)).toEqual(['models', 'pinned', 'chats']);
    expect(arrangeAllHomeSections(moved)).toContain('tasks');
    expect(hiddenHomeSections(moved)).toEqual(['tasks']);
    expect(arrangeHomeSections(moveHomeSection(moved, 'pinned', 1)).slice(0, 3)).toEqual(['models', 'chats', 'pinned']);
  });

  it('moves a visible section to the top or bottom without showing hidden sections', () => {
    const hiddenTools = setHomeSectionShown({}, 'tools', false);
    const top = moveHomeSectionTo(hiddenTools, 'reminders', 'top');
    expect(arrangeHomeSections(top)[0]).toBe('reminders');
    expect(arrangeHomeSections(top)).not.toContain('tools');
    expect(hiddenHomeSections(top)).toContain('tools');
    const bottom = moveHomeSectionTo(top, 'reminders', 'bottom');
    const visible = arrangeHomeSections(bottom);
    expect(visible[visible.length - 1]).toBe('reminders');
    expect(bottom.order).toHaveLength(HOME_SECTIONS.length);
  });

  it('restores hidden sections', () => {
    const hidden = setHomeSectionShown({}, 'tools', false);
    const restored = setHomeSectionShown(hidden, 'tools', true);
    expect(arrangeHomeSections(restored)).toContain('tools');
    expect(hiddenHomeSections(restored)).toEqual([]);
  });

  it('migrates older saved layouts once, filters unknown ids and sets a one-time review notice', () => {
    const raw = { order: ['chats', 'models', 'bogus'], hidden: ['tools', 'nope'], toolsOpen: true };
    const migrated = migrateHomeLayout(raw, 1);
    expect(migrated.reviewNotice).toBe(true);
    expect(migrated.toolsOpen).toBe(true);
    expect(migrated.hidden).toEqual(['tools']);
    expect(new Set(migrated.order)).toEqual(new Set(defaults));
    expect(migrated.order).toHaveLength(defaults.length);
    expect(migrateHomeLayout(raw, HOME_LAYOUT_VERSION).reviewNotice).toBeUndefined();
    expect(migrateHomeLayout({}, 1)).toEqual({});
    expect(dismissHomeReviewNotice(migrated).reviewNotice).toBe(false);
  });

  it('records previous layout for undo and restores it after a reset', () => {
    const hidden = setHomeSectionShown({}, 'chats', false);
    useHomeLayout.getState().setLayout(hidden);
    expect(useHomeLayout.getState().layout).toEqual(hidden);
    useHomeLayout.getState().undo();
    expect(useHomeLayout.getState().layout).toEqual({});
    useHomeLayout.getState().setLayout(hidden);
    useHomeLayout.getState().reset();
    expect(arrangeHomeSections(useHomeLayout.getState().layout)).toEqual(defaults);
    useHomeLayout.getState().undo();
    expect(arrangeHomeSections(useHomeLayout.getState().layout)).not.toContain('chats');
  });
});

describe('Home item labels (NBUG-18)', () => {
  it('labels Chat, Agent mode and Coding as AI Tools and standalone screens or widgets as Mini Apps', () => {
    expect(homeTileKind('chat')).toBe('ai-tool');
    expect(homeTileKind('agent', 'agent')).toBe('ai-tool');
    expect(homeTileKind('coding', 'coding')).toBe('ai-tool');
    expect(homeTileKind('jobs')).toBe('mini-app');
    expect(homeTileKind('chat', 'chat', true)).toBe('mini-app');
    expect(homeKindLabel('ai-tool')).toBe('AI Tool');
    expect(homeKindLabel('mini-app')).toBe('Mini App');
  });
});
