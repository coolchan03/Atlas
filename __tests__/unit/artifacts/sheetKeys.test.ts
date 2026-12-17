import { gridKeyAction, step } from '../../../src/artifacts/sheetKeys';

it('moves with arrows and Tab, and grows the selection with Shift', () => {
  expect(gridKeyAction({ key: 'ArrowDown' }, false)).toEqual({ type: 'move', dRow: 1, dCol: 0, extend: false });
  expect(gridKeyAction({ key: 'ArrowLeft', shift: true }, false)).toEqual({ type: 'move', dRow: 0, dCol: -1, extend: true });
  expect(gridKeyAction({ key: 'Tab', shift: true }, false)).toEqual({ type: 'move', dRow: 0, dCol: -1, extend: false });
});

it('starts editing with Enter, F2 or a typed character, and clears with Delete', () => {
  expect(gridKeyAction({ key: 'Enter' }, false)).toEqual({ type: 'edit' });
  expect(gridKeyAction({ key: 'F2' }, false)).toEqual({ type: 'edit' });
  expect(gridKeyAction({ key: '7' }, false)).toEqual({ type: 'edit', text: '7' });
  expect(gridKeyAction({ key: 'Backspace' }, false)).toEqual({ type: 'clear' });
});

it('keeps or drops the edit with Enter, Tab and Escape while editing', () => {
  expect(gridKeyAction({ key: 'Enter' }, true)).toEqual({ type: 'commit', dRow: 1, dCol: 0 });
  expect(gridKeyAction({ key: 'Tab' }, true)).toEqual({ type: 'commit', dRow: 0, dCol: 1 });
  expect(gridKeyAction({ key: 'Escape' }, true)).toEqual({ type: 'cancel' });
  expect(gridKeyAction({ key: 'a' }, true)).toBeNull();
});

it('leaves shortcuts such as Ctrl+S to the rest of the app', () => {
  expect(gridKeyAction({ key: 's', ctrl: true }, false)).toBeNull();
  expect(gridKeyAction({ key: 'Shift' }, false)).toBeNull();
});

it('stays inside the grid', () => {
  expect(step({ row: 0, col: 0 }, { dRow: -1, dCol: -1 }, { rows: 3, cols: 3 })).toEqual({ row: 0, col: 0 });
  expect(step({ row: 2, col: 2 }, { dRow: 1, dCol: 1 }, { rows: 3, cols: 3 })).toEqual({ row: 2, col: 2 });
});
