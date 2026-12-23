/**
 * Legacy route compatibility (audit F19): the canonical Agents gallery is the one screen in shell/AgentsScreen,
 * used by the Agents destination, Workspace and direct screens alike. Keep this re-export so older imports open
 * the same gallery with the same search, filters, portraits and actions.
 */
export { AgentsScreen } from '../shell/AgentsScreen';
