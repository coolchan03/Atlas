/**
 * Screens added in the December 2026 feature round. They are registered here (navigation/screenRegistry.ts) so the navigator
 * mounts them without each one adding lines to AppNavigator.tsx. Imported once from App.tsx.
 */
import { registerScreen } from './navigation/screenRegistry';
import { WatchersScreen } from './watchers/WatchersScreen';
import { GameSheetsScreen } from './game/GameSheetsScreen';

registerScreen({ name: 'Watchers', component: WatchersScreen });
registerScreen({ name: 'GameSheets', component: GameSheetsScreen });
