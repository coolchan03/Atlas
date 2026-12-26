/** Shared Agent data shape. Kept in a leaf module so agents and stores do not import each other. */
import type { AgentMemoryRecord } from './agentMemory';

export interface Agent {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  /** Learned by learning mode (manager-approved). Added under the system prompt. Editable. */
  lessons?: string;
  /** Per-agent model settings. Unset = use the global settings. */
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  repeatPenalty?: number;
  /** Context length takes effect when the model next loads (it is set when the agent is chosen). */
  contextLength?: number;
  /** Facts the user asked this agent to remember (on this phone only). Kept in sync with memoryRecords. */
  memories?: string[];
  /** Reviewable memory records: provenance, owner agent, retention, approval and sync flags (audit AG14). */
  memoryRecords?: AgentMemoryRecord[];
  configurationHistory?: import('../types').AgentCheckpoint[];
  labCase?: import('../learning/agentLab').LabCase;
  labRuns?: import('../learning/agentLab').LabRun[];
  /** Preferred text model: chosen automatically when this agent is picked. Unset = keep the current model. */
  modelId?: string;
  /** Voice profile used to read this agent's replies aloud. Unset = the saved voice. */
  voiceProfileId?: string;
  /** Per-agent tool list (e.g. web_search). Unset = use the global tool toggles. */
  enabledTools?: string[];
  /** Whether other agents may ask this one (the Assistant asks, with the person's OK each time). Unset = yes for working agents, never for pals and the Therapist. */
  consultable?: boolean;
  /** A specialist: kept out of the chat and Home pickers, listed under Specialists on the Agents screen. Only agents whose prompt really changes the answers (safety facts, citing exact words) are shipped this way. */
  hidden?: boolean;
  /** 'pal' = a character to talk to or role-play with (Friend, Jake). Unset = a working agent, except the two pals Atlas ships. */
  kind?: 'agent' | 'pal';
  /** Built-in or chosen portrait variant id (one of SHELLY_VARIANTS). Unset = derive from the agent id or its category. */
  portraitId?: string;
  /** Custom portrait image chosen from the device. Unset = use the portrait variant. */
  portraitUri?: string;
  /** How the portrait is framed: a mascot or a portrait crop. */
  portraitStyle?: 'mascot' | 'portrait';
  /** Shown first in the Favorites filter on the Agents screen. */
  favorite?: boolean;
  /** A project folder whose documents this agent uses in every new chat (a chat that is already in a project keeps its own). */
  projectId?: string;
  /** Names of Skills (from the skill library) this agent specialises in. They apply even if the person never added them to Skills. */
  skills?: string[];
  /** Quick facts about the pal character for reference (shown on their edit screen). */
  palProfile?: { age?: string; occupation?: string; origin?: string; appearance?: string };
  createdAt: string;
  updatedAt: string;
  /** Set only on a sync conflict copy: which device it came from. */
  syncConflictOrigin?: import('../types/syncConflict').SyncConflictOrigin;
}

