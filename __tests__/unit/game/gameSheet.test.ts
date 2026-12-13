import { applySheetAction, newSheet } from '../../../src/game/sheet';
import { runGameSheetTool } from '../../../src/game/gameSheetTool';
import { useGameSheets } from '../../../src/game/sheetStore';

beforeEach(() => useGameSheets.setState({ sheets: [] }));

test('hit points stay between zero and the maximum, and a fall to zero is said', () => {
  const sheet = newSheet('Ember Keep', 'Mira', 12);
  const hurt = applySheetAction(sheet, { action: 'hurt', amount: '20' });
  expect(hurt.sheet.hp).toBe(0);
  expect(hurt.reply).toMatch(/The character is down/);
  expect(applySheetAction(hurt.sheet, { action: 'heal', amount: '99' }).sheet.hp).toBe(12);
  expect(applySheetAction(sheet, { action: 'hurt', amount: 'lots' }).reply).toMatch(/whole number/);
});

test('items and allies are added once, removed by name, and an unknown removal is said', () => {
  let sheet = newSheet('Ember Keep', 'Mira');
  sheet = applySheetAction(sheet, { action: 'add_item', value: 'rope' }).sheet;
  sheet = applySheetAction(sheet, { action: 'add_item', value: 'rope' }).sheet;
  expect(sheet.items).toEqual(['rope']);
  expect(applySheetAction(sheet, { action: 'remove_item', value: 'lamp' }).reply).toMatch(/no item called lamp/);
  expect(applySheetAction(sheet, { action: 'remove_item', value: 'rope' }).sheet.items).toEqual([]);
  expect(applySheetAction(sheet, { action: 'dance' }).reply).toMatch(/action must be/);
});

test('the tool keeps a sheet per game across calls, ignoring capital letters', async () => {
  await runGameSheetTool({ game: 'Ember Keep', action: 'add_item', value: 'torch', character: 'Mira' });
  await runGameSheetTool({ game: 'ember keep', action: 'hurt', amount: '3' });
  const shown = await runGameSheetTool({ game: 'EMBER KEEP', action: 'show' });
  expect(shown).toContain('hit points 7 of 10');
  expect(shown).toContain('torch');
  expect(useGameSheets.getState().sheets).toHaveLength(1);
  expect(await runGameSheetTool({ action: 'show' })).toMatch(/which game/);
});
