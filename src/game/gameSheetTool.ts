import type { ToolDefinition } from '../services/tools/types';
import { applySheetAction } from './sheet';
import { useGameSheets } from './sheetStore';

export const GAME_SHEET_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'game_sheet', name: 'game_sheet', displayName: 'Game character sheet', icon: 'user',
    description: 'The player\'s character sheet for a game, kept outside the chat so it survives a long game. action: show, hurt or heal (amount), add_item, remove_item, add_ally, remove_ally, note (value). Always use it for hit points and items instead of remembering them. The first call for a new game makes its sheet.',
    parameters: {
      game: { type: 'string', description: 'The name of the game or world', required: true },
      action: { type: 'string', description: 'show, hurt, heal, add_item, remove_item, add_ally, remove_ally or note', required: true },
      value: { type: 'string', description: 'The item, ally or note' },
      amount: { type: 'string', description: 'Hit points to take or give' },
      character: { type: 'string', description: 'The character name, used only when the sheet is new' },
    },
  },
];

export async function runGameSheetTool(args: Record<string, unknown>): Promise<string> {
  const game = String(args.game ?? '').trim();
  if (!game) return 'Say which game this is for.';
  const store = useGameSheets.getState();
  const sheet = store.ensure(game, String(args.character ?? ''));
  if (!sheet) return 'There are too many saved games. Remove one on the Game sheets screen first.';
  const result = applySheetAction(sheet, args);
  if (result.sheet !== sheet) store.put(result.sheet);
  return result.reply;
}
