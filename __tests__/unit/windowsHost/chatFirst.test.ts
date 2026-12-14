import { activityLine, asksForDay, DESKTOP_TOOLS, desktopPlaces, TRY_ASKS } from '../../../src/windowsHost/chatFirst';

it('lists the other pages in the person\'s order, without chats or hidden pages', () => {
  const places = desktopPlaces(['settings', 'chats', 'home', 'models', 'compass'], ['settings', 'chats', 'home', 'models']);
  expect(places.map((p) => p.id)).toEqual(['settings', 'home', 'models']);
});

it('shows four different asks a day and moves on the next day', () => {
  const today = asksForDay(3);
  expect(today).toHaveLength(4);
  expect(new Set(today.map((a) => a.label)).size).toBe(4);
  expect(asksForDay(4)[0]).toEqual(today[1]);
  expect(asksForDay(3 + TRY_ASKS.length)).toEqual(today);
});

it('says only what is running', () => {
  expect(activityLine(0, 0)).toBe('');
  expect(activityLine(1, 0)).toBe('1 watcher');
  expect(activityLine(3, 1)).toBe('1 scheduled task, 3 watchers');
});

it('names a screen and icon for every tool, each once', () => {
  expect(new Set(DESKTOP_TOOLS.map((t) => t.id)).size).toBe(DESKTOP_TOOLS.length);
  for (const t of DESKTOP_TOOLS) { expect(t.screen).toBeTruthy(); expect(t.icon).toBeTruthy(); }
});
