import { activityLine, asksForDay, DESKTOP_TOOLS, TRY_ASKS } from '../../../src/windowsHost/chatFirst';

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

it('keeps My practice inside business projects and opens the combined Documents screen', () => {
  expect(DESKTOP_TOOLS.some((t) => t.id === 'practice')).toBe(false);
  expect(DESKTOP_TOOLS.find((t) => t.id === 'documents')?.screen).toBe('DocumentsWorkspace');
});
