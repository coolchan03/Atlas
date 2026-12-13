/**
 * The character sheet of a game, kept apart from the chat so a long game does not lose it when the chat is shortened. Pure rules:
 * the store keeps the sheets, the game_sheet tool and the screen both change them through applySheetAction.
 */
export interface Sheet {
  game: string;
  character: string;
  hp: number;
  maxHp: number;
  items: string[];
  allies: string[];
  notes: string[];
}

const MAX_LIST = 40;
const MAX_NOTES = 30;
const text = (v: unknown, max: number): string => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const whole = (v: unknown, fallback: number): number => (Number.isFinite(Number(v)) && String(v ?? '').trim() !== '' ? Math.trunc(Number(v)) : fallback);

export function newSheet(game: string, character = '', maxHp = 10): Sheet {
  const hp = Math.min(999, Math.max(1, maxHp));
  return { game: text(game, 60), character: text(character, 60), hp, maxHp: hp, items: [], allies: [], notes: [] };
}

export function describeSheet(s: Sheet): string {
  return [
    `${s.game}: ${s.character || 'unnamed character'}, hit points ${s.hp} of ${s.maxHp}.`,
    `Items: ${s.items.join(', ') || 'none'}.`,
    `Allies: ${s.allies.join(', ') || 'none'}.`,
    ...(s.notes.length ? [`Notes: ${s.notes.join(' | ')}`] : []),
  ].join('\n');
}

const addTo = (list: string[], value: string, max: number): string[] => (!value || list.includes(value) ? list : [...list, value].slice(-max));

/**
 * One change to a sheet. Returns the new sheet and a line to tell the player. A change that makes no sense (no name, unknown action)
 * leaves the sheet as it was and says why, so the model sees the problem instead of believing it worked.
 */
export function applySheetAction(sheet: Sheet, args: Record<string, unknown>): { sheet: Sheet; reply: string } {
  const action = text(args.action, 20).toLowerCase();
  const value = text(args.value, 120);
  switch (action) {
    case 'show': return { sheet, reply: describeSheet(sheet) };
    case 'hurt': case 'heal': {
      const amount = Math.abs(whole(args.amount ?? args.value, NaN));
      if (!Number.isFinite(amount)) return { sheet, reply: 'Say how many hit points, as a whole number.' };
      const hp = Math.min(sheet.maxHp, Math.max(0, sheet.hp + (action === 'hurt' ? -amount : amount)));
      const next = { ...sheet, hp };
      return { sheet: next, reply: `${action === 'hurt' ? 'Lost' : 'Gained'} ${amount}. Hit points ${hp} of ${sheet.maxHp}.${hp === 0 ? ' The character is down.' : ''}` };
    }
    case 'add_item': return value ? { sheet: { ...sheet, items: addTo(sheet.items, value, MAX_LIST) }, reply: `Added item: ${value}.` } : { sheet, reply: 'Name the item.' };
    case 'remove_item': return { sheet: { ...sheet, items: sheet.items.filter((i) => i !== value) }, reply: sheet.items.includes(value) ? `Removed item: ${value}.` : `There is no item called ${value}.` };
    case 'add_ally': return value ? { sheet: { ...sheet, allies: addTo(sheet.allies, value, MAX_LIST) }, reply: `Added ally: ${value}.` } : { sheet, reply: 'Name the ally.' };
    case 'remove_ally': return { sheet: { ...sheet, allies: sheet.allies.filter((a) => a !== value) }, reply: sheet.allies.includes(value) ? `Removed ally: ${value}.` : `There is no ally called ${value}.` };
    case 'note': return value ? { sheet: { ...sheet, notes: addTo(sheet.notes, value, MAX_NOTES) }, reply: 'Saved the note.' } : { sheet, reply: 'Write the note.' };
    default: return { sheet, reply: 'action must be show, hurt, heal, add_item, remove_item, add_ally, remove_ally or note.' };
  }
}
