import type { FutureSlot } from './types';
import { documentEditingSlot } from './documentEditing';
import { databaseBrowserSlot } from './databaseBrowser';
import { machineControlSlot } from './machineControl';
import { codingAgentSlot } from './codingAgent';
import { searxngSlot } from './searxng';
import { watchersSlot } from './watchers';
import { crmSlot } from './crm';
import { painPointMiningSlot } from './painPointMining';
import { gameMasterSlot } from './gameMaster';
import { miniAppPrototypesSlot } from './miniAppPrototypes';
import { youtubeVercelSlot } from './youtubeVercel';

/** Every planned feature, in roadmap order. Read-only: no screen, tool or task uses this yet. */
export const FUTURE_SLOTS: readonly FutureSlot[] = [
  documentEditingSlot,
  databaseBrowserSlot,
  machineControlSlot,
  codingAgentSlot,
  searxngSlot,
  watchersSlot,
  crmSlot,
  painPointMiningSlot,
  gameMasterSlot,
  miniAppPrototypesSlot,
  youtubeVercelSlot,
];
