/** What the model is told about the app's own tools (appTools.ts runs them). Pure data. */
import type { ToolDefinition } from '../services/tools/types';

export const APP_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'open_screen', name: 'open_screen', displayName: 'Open a screen', icon: 'external-link',
    description: 'Opens a screen or mini app of this app for the person, by its name (for example "My practice", "Maps", "Music studio"). If the name is not exact, it returns the closest screens to choose from.',
    parameters: { name: { type: 'string', description: 'The screen to open, or words for what the person wants to do.', required: true } },
  },
  {
    id: 'read_screen_records', name: 'read_screen_records', displayName: 'Read saved records', icon: 'database',
    description: 'Reads what the person saved on a screen of this app (clients, journal, study sets, trips, letters and so on) so you can answer from it. The person is asked first.',
    parameters: { screen: { type: 'string', description: 'The screen whose records are needed, for example "My practice" or "Journal".', required: true } },
  },
];
