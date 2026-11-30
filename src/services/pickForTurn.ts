import { llmService } from './llm';
import { getActiveEngineService } from './engines';
import { liteRTService } from './litert';
import { useRemoteServerStore } from '../stores/remoteServerStore';
import { confirmMoreTools, moreAllowed, pickSkillNames, pickTools } from './modelPicks';
import { LIBRARY_TOOL_IDS } from './researchLibrary/tools';
import { skillMenu } from '../skills/selectSkills';
import { skillsFor } from '../skills/agentSkills';
import logger from '../utils/logger';

/** What the model chose for this message (see modelPicks.ts): the tools to send and the skills to follow. Absent parts use the usual word matching. */
export interface TurnPicks { tools?: string[]; skills?: string[] | null }

/**
 * Lets the model choose its own tools and skills for this message (modelPicks.ts): nothing is switched on per chat. Only asks when there is
 * a real choice (more tools than the limit, several skills that fit) and only a local model is asked. Never throws: on any trouble the
 * usual word matching stands. `candidates` are the tools the message could use.
 */
export async function pickForTurn(conversation: any, messageText: string, candidates: string[]): Promise<TurnPicks> {
  try {
    const usingRemote = !!useRemoteServerStore.getState().activeRemoteTextModelId;
    const litert = getActiveEngineService() === liteRTService;
    const generate = usingRemote ? null : litert ? undefined : (s: string, u: string) => llmService.generateToolSelection(s, u);
    const id = conversation?.id as string | undefined;
    const picked = await pickTools(messageText, candidates, { generate, confirmMore: id ? confirmMoreTools(id) : undefined, allowMore: !!id && moreAllowed(id) });
    // The tools the chat's own instructions rely on are never left to the model's choice: project memory, and the project's research libraries.
    const kept = candidates.filter((t) => t === 'update_project_document' || (LIBRARY_TOOL_IDS as readonly string[]).includes(t));
    const menu = skillMenu(messageText, skillsFor(conversation?.agentId, conversation?.projectId, conversation?.examCode));
    // A skill called by name (/summarize ...) needs no choosing.
    const skills = /^\s*\//.test(messageText) ? null : await pickSkillNames(messageText, menu, { generate });
    return { tools: [...new Set([...picked, ...kept])], skills };
  } catch (e) { logger.warn(`[PICK] the model's choice was not used: ${String(e)}`); return {}; }
}
