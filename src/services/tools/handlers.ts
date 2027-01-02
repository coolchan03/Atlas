import { registerWebPageReader } from './webPageReader';
import { logIgnored } from '../../utils/logIgnored';
import { randomNumber, rollDice } from './randomTool';
import { toolCallSchemaProblem } from './toolSchema';
import { Platform } from 'react-native';
import { runStudyTool } from '../../study/studyTools';
import { runPublicData } from './publicData';

/** Facts looked up from outside the chat: public data services, and the study and science helpers. */
const runLookupTool = (name: string, args: Record<string, unknown>) => (name === 'public_data' ? runPublicData(args) : runStudyTool(name, args));
import { noteStage } from '../../atlasTools/stageTimes';
import DeviceInfo from 'react-native-device-info';
import { ToolCall, ToolResult, ToolOutput, ToolAttachment } from './types';
import type { RagSearchResult } from '../rag';
import logger from '../../utils/logger';
import { diagnosticChatError } from './chatPrivacy';
import { searchWeb } from './webSearchProviders';
import { libraryToolAnswer } from '../../atlasTools/offlineLibrary';
import * as DT from '../../atlasTools/deviceTools';
import { NETWORK_TOOLS, offGridOn } from '../../atlasTools/offGridState';
import { arg, requireString, EMPTY_WRITE } from './toolArgs';
import { braveSearch } from './braveSearch';
import { addSource, findUpdates, resolverFor } from '../../standards/updates';
import { caseStatus } from '../../standards/caseStatus';
import { profileFor } from '../../standards/profiles';
export { braveSearch };
import { fetchPublicUrl, forceHttps, isBlockedUrl } from './urlSafety';
import { parseBoundedHtml, readResponseTextCapped } from '../../utils/boundedHtml';
import { evaluateExpression } from '../../utils/arithmetic';
import { runCodingTask } from '../../coding/codingTool';
import { runCodingTests } from '../../coding/sandboxTestRunner';
import { PERSON_TOOL_NAMES } from './personTools';
import { RESUME_TOOL_IDS, runResumeTool } from '../../resume/resumeTools';
import { WORK_TOOL_IDS, runReceiptImageTool, runReviewSkillDeepTool, runWorkTool } from './workTools';
import { ROLE_TOOL_IDS, runRoleTool } from '../../roles/roleTools';
import { markPlanned } from '../../coding/bigTaskPlan';
import { pathForChat } from '../../coding/workFolder';
import { EXTRA_TOOL_IDS, runExtraTool } from './extraTools';
import { CALENDAR_TOOL_IDS, runCalendarTool } from './calendarTools';
import { BUSINESS_TOOL_IDS, runBusinessTool } from './businessTools';
import { runManageDocument } from '../../documents/manageDocument';
import { STORY_BIBLE_TOOL_IDS, runStoryBibleTool } from './storyBibleTool';
import { runDeepResearchTool } from '../deepResearch';
import { runDelegateTask } from '../../agents/delegateTask';
import { runSaveSkillTool } from '../../skills/saveSkillTool';
import { CHECKPOINT_TOOL_IDS, runCheckpointTool } from './checkpointTool';
import { SSH_TOOL_IDS, runSshTool } from '../../remote/sshTool';
import { X_SEARCH_TOOL_IDS, runXSearchTool } from './xSearch';
import { EXPORT_TRAJECTORY_TOOL_IDS, runExportTrajectoryTool } from './exportTrajectoryTool';
import { currentTarget } from '../../platform/featureSupport';
import { toolUnavailableReason } from '../../platform/toolAvailability';
import { isToolDeclared } from '../../platform/toolManifest';
import { currentToolKeyState } from './toolCredentials';
import { liveToolRuntimeState } from '../../platform/toolRuntimeState';

function makeResult(call: ToolCall, start: number, opts: { content: string; error?: string; attachments?: ToolAttachment[] }): ToolResult {
  const durationMs = Date.now() - start;
  noteStage('tools', durationMs);
  return {
    toolCallId: call.id, name: call.name, content: opts.content, error: opts.error, durationMs,
    ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
  };
}

export async function executeToolCall(call: ToolCall): Promise<ToolResult> {
  const start = Date.now();
  try {
    const out = await dispatchTool(call);
    if (typeof out === 'string') return makeResult(call, start, { content: out });
    return makeResult(call, start, { content: out.content, attachments: out.attachments });
  } catch (error: any) {
    logger.error(`[Tools] Error executing ${call.name}:`, diagnosticChatError(call.context?.conversationId, error));
    // A code-level failure from a missing or wrong value is told in words the model and the person can act on.
    const unreadable = error instanceof TypeError ? toolCallSchemaProblem(call) : null;
    const message = unreadable ? `The "${call.name}" tool was not run: ${unreadable}.` : error.message;
    return makeResult(call, start, { content: '', error: message || 'Tool execution failed' });
  }
}

async function dispatchTool(call: ToolCall): Promise<string | ToolOutput> {
  // Off-grid mode is enforced here, where tools actually run, not only when a
  // chat builds its tool list (remote providers, learning and other callers too).
  if (call.signal?.aborted) throw new Error(`The "${call.name}" tool was cancelled before it ran.`);
  // Platform, manifest, host and API-key availability are checked again here, at the execution boundary
  // (audit F22/A02), so a stale saved tool list, an undocumented tool or a direct call cannot run without its
  // real prerequisites. The registry and dispatcher read the same toolManifest.ts entry.
  const target = currentTarget();
  const keys = currentToolKeyState();
  const runtime = await liveToolRuntimeState(target);
  const blocked = toolUnavailableReason(call.name, target, {
    ...runtime, apiKeys: { xai: keys.xaiKey, github: keys.githubToken },
  });
  if (blocked) throw new Error(isToolDeclared(call.name) ? blocked : `Unknown tool: ${call.name}`);
  if (NETWORK_TOOLS.includes(call.name) && offGridOn()) {
    return 'Off-grid mode is on, so internet tools are off. Answer from the offline library and what you know, and say the answer was not checked online.';
  }
  if (call.name === 'deep_research') return runDeepResearchTool(call.arguments ?? {});
  if (call.name === 'delegate_task') return runDelegateTask(call.arguments ?? {}, { conversationId: call.context?.conversationId, projectId: call.context?.projectId, signal: call.signal });
  if (call.name === 'save_skill') return runSaveSkillTool(call.arguments ?? {});
  if (call.name === 'improve_skill') return runImproveSkill(call);
  if (CHECKPOINT_TOOL_IDS.has(call.name)) return runCheckpointTool(call.name, call.arguments ?? {});
  if (SSH_TOOL_IDS.has(call.name)) return runSshTool(call.name, call.arguments ?? {});
  if (X_SEARCH_TOOL_IDS.has(call.name)) return runXSearchTool(call.arguments ?? {});
  if (call.name === 'agent_reach') return (await import('../../agentReach/agentReach')).runAgentReachTool(call.arguments ?? {}, call.signal);
  if (EXPORT_TRAJECTORY_TOOL_IDS.has(call.name)) return runExportTrajectoryTool(call.arguments ?? {}, call.context?.conversationId);
  if (call.name === 'write_book' || call.name === 'start_long_run') {
    return (await import('../../assistant/longTaskTools')).runLongTaskTool(call.name, call.arguments ?? {}, call.context);
  }
  if (CALENDAR_TOOL_IDS.has(call.name)) return runCalendarTool(call.name, call.arguments ?? {});
  if (BUSINESS_TOOL_IDS.has(call.name)) return runBusinessTool(call.name, call.arguments ?? {}, call.context?.projectId);
  if (EXTRA_TOOL_IDS.has(call.name)) return runExtraTool(call.name, call.arguments ?? {}, call.context);
  if (call.name === 'ask_specialist') return require('../agentConsult').consultSpecialist(call.arguments ?? {}, call.signal);
  if (call.name.startsWith('browse_')) return (await import('../browser/browserTools')).runBrowserTool(call.name, call.arguments ?? {});
  if (call.name.startsWith('github_')) return (await import('../github/githubTools')).runGitHubTool(call.name, call.arguments ?? {});
  if (call.name === 'check_continuity') return (await import('../../story/continuityTool')).checkContinuity(call.arguments ?? {}, call.context?.projectId);
  if (call.name === 'write_pdf') return (await import('../pdf/pdfTool')).runWritePdfTool(call.arguments ?? {});
  if (call.name === 'morning_digest') return (await import('../../digest/gather')).morningDigestText();
  if (PERSON_TOOL_NAMES.has(call.name)) return (await import('./personTools')).runPersonTool(call);
  if (RESUME_TOOL_IDS.has(call.name)) return runResumeTool(call.name, call.arguments ?? {});
  if (call.name === 'step_plan') {
    const plan = runWorkTool(call.name, call.arguments ?? {});
    // Only a saved plan counts for the plan-first rule; a refused plan must not unlock a big coding_task.
    markPlanned(call.context?.conversationId);
    return plan;
  }
  if (call.name === 'review_skill') return runReviewSkillDeepTool(String(call.arguments?.text ?? ''));
  if (call.name === 'read_receipt' && (call.arguments?.image || call.arguments?.image_base64)) return runReceiptImageTool(call.arguments ?? {});
  if (WORK_TOOL_IDS.has(call.name)) return runWorkTool(call.name, call.arguments ?? {});
  if (ROLE_TOOL_IDS.has(call.name)) return runRoleTool(call.name, call.arguments ?? {});
  if (STORY_BIBLE_TOOL_IDS.has(call.name)) return runStoryBibleTool(call);
  if (call.name === 'queue_for_approval') return (await import('../approvals/approvalQueue')).queueForApproval(call.arguments ?? {});
  if (call.name === 'run_shell') {
    const shell = await import('./shellTool');
    if (!shell.shellAvailable()) throw new Error('This build cannot run the run_shell tool: it needs the Windows desktop host.');
    return shell.runShellTool(call.arguments ?? {});
  }
  if (call.name === 'git_pull_request') return (await import('../../coding/gitStepsTool')).runGitPullRequestTool(call.arguments ?? {}, call.context?.conversationId);
  if (call.name === 'capture_api') return (await import('../../coding/reverseApiTool')).runReverseApiTool(call.arguments ?? {});
  if (call.name === 'edit_pdf') return (await import('../../pdfEdit/pdfEditTool')).runPdfEditTool(call.arguments ?? {});
  if (call.name === 'create_document' || call.name === 'create_spreadsheet' || call.name === 'create_presentation') return (await import('../../documents/officeCreate')).runOfficeCreateTool(call.name, call.arguments ?? {});
  if (call.name === 'edit_document' || call.name === 'edit_spreadsheet' || call.name === 'edit_presentation') return (await import('../../documents/documentEdit')).runDocumentEditTool(call.arguments ?? {}, call.name);
  if (call.name === 'youtube_transcript') return (await import('../../youtube/fetchTranscript')).runYoutubeTool(call.arguments ?? {});
  if (call.name === 'analysis') return (await import('../../analysis')).analysisTool(call.arguments ?? {});
  if (call.name === 'test_hypothesis') {
    const { runAutoTest } = await import('../../hypothesis/autoTest');
    return (await runAutoTest(String(call.arguments?.question ?? ''), { keepLab: true })).summary;
  }
  if (call.name === 'statement_to_csv') return (await import('../../accounting/statementTool')).runStatementTool(call.arguments ?? {}, call.context?.conversationId);
  if (call.name === 'activate_skill') {
    const name = requireString(call, 'skill')?.trim().toLowerCase().replace(/^\//, '');
    if (!name) throw new Error('Choose a skill from the available skills list.');
    if (!call.context?.conversationId) throw new Error('An active chat is required to load a skill.');
    const conversation = require('../../stores/chatStore').useChatStore.getState().conversations
      .find((item: { id: string }) => item.id === call.context?.conversationId);
    if (!conversation) throw new Error('This chat no longer exists; no skill was loaded.');
    const skill = (require('../../skills/agentSkills') as typeof import('../../skills/agentSkills')).findChatSkill(conversation, name);
    if (!skill) throw new Error(`The skill "${name}" is not enabled for this chat.`);
    if (call.arguments?.script) return require('../../skills/runSkillScript').runSkillScript(skill, call.arguments, conversation);
    const page = Number(call.arguments?.page);
    if (Number.isFinite(page) && page > 0) return require('../../skills/selectSkills').skillPage(skill, page);
    const instructions: string = require('../../skills/selectSkills').skillInstructions(
      skill, String(call.arguments?.request ?? ''),
      require('../../stores/appStore').useAppStore.getState().settings.contextLength || 4096,
    );
    const onComputer = require('../../skills/skillCapabilities').analyzeSkillCapability(skill).scriptHost === 'computer';
    return onComputer ? `${await require('../../skills/skillScripts').prepareSkillScripts(skill)}\n\n${instructions}` : instructions;
  }
  if (call.name === 'game_sheet') return (await import('../../game/gameSheetTool')).runGameSheetTool(call.arguments ?? {});
  if (call.name === 'build_mini_app') return (await import('../../miniapp/miniApp')).runMiniAppTool(call.arguments ?? {});
  if (call.name === 'people_crm') return (await import('../../crm/crmTool')).runCrmTool(call.arguments ?? {});
  if (call.name === 'query_database') return (await import('../../database/dbTool')).runDatabaseTool(call.arguments ?? {});
  if (call.name === 'run_code') return (await import('../sandbox/sandboxTools')).runSandboxTool(call.arguments ?? {});
  if (call.name === 'check_page') return (await import('../sandbox/sandboxTools')).runCheckPageTool(call.arguments ?? {});
  if (call.name === 'run_checks') return (await import('../sandbox/sandboxTools')).runChecksTool(call.arguments ?? {});
  if (call.name === 'read_attached_document') {
    const attachmentId = requireString(call, 'attachment_id');
    if (!attachmentId || !call.context?.conversationId) throw new Error('An attachment reference and active chat are required.');
    const conversation = require('../../stores/chatStore').useChatStore.getState().conversations
      .find((item: { id: string }) => item.id === call.context?.conversationId);
    return require('../chat/attachmentReader').readConversationAttachment(conversation, attachmentId, Number(call.arguments?.offset) || 0);
  }
  if (call.name === 'manage_document') return runManageDocument(call.arguments ?? {}, call.context?.conversationId);
  // Research-library tools (library_search, library_read ...) live in their own module.
  if (call.name.startsWith('library_')) return (await import('../researchLibrary/tools')).runLibraryTool(call.name, call.arguments, call.context?.projectId);
  // Coding tasks write files into the workspace and reply with paths only (see src/coding/codingTool.ts).
  if (call.name === 'coding_task') {
    const task = requireString(call, 'task');
    if (!task) throw new Error('Missing required parameter: task');
    const chatId = call.context?.conversationId;
    const remember = typeof call.arguments?.remember === 'string' ? call.arguments.remember : undefined;
    const testFirst = call.arguments?.test_first === true
      ? { command: typeof call.arguments.test_command === 'string' ? call.arguments.test_command : '', runTests: (command: string) => runCodingTests(command, chatId) }
      : undefined;
    return runCodingTask(task, { projectId: call.context?.projectId, conversationId: chatId, remember, testFirst, review: call.arguments?.review === true });
  }
  if (call.name === 'edit_calendar_event') {
    return DT.editCalendarEvent({
      ref: String(call.arguments?.ref ?? ''), match: String(call.arguments?.match_title ?? ''),
      title: String(call.arguments?.title ?? ''), start: String(call.arguments?.start ?? ''), end: String(call.arguments?.end ?? ''),
      location: String(call.arguments?.location ?? ''), description: String(call.arguments?.description ?? ''),
    });
  }
  switch (call.name) {
    case 'web_search': {
      const q = requireString(call, 'query');
      if (!q) throw new Error('Missing required parameter: query');
      return handleWebSearch(q);
    }
    case 'calculator':
      return handleCalculator(call.arguments.expression);
    case 'random_number':
      return randomNumber(call.arguments as Record<string, unknown>);
    case 'roll_dice':
      return rollDice(call.arguments as Record<string, unknown>);
    case 'public_data':
    case 'find_image':
    case 'study_helpers':
    case 'study_math':
    case 'science_data':
      return runLookupTool(call.name, call.arguments as Record<string, unknown>);
    case 'get_current_datetime':
      return handleGetDatetime(call.arguments.timezone);
    case 'get_device_info':
      return handleGetDeviceInfo(call.arguments.info_type);
    case 'search_knowledge_base': {
      const q = requireString(call, 'query');
      if (!q) throw new Error('Missing required parameter: query');
      return handleSearchKnowledgeBase(q, call.context?.projectId);
    }
    case 'update_project_document': {
      const name = requireString(call, 'name');
      const content = requireString(call, 'content');
      if (!name || !content) throw new Error('Missing required parameter: name and content');
      return handleUpdateProjectDocument({ name, content, mode: call.arguments?.mode, projectId: call.context?.projectId, signal: call.signal });
    }
    case 'search_offline_library': {
      const q = requireString(call, 'query');
      if (!q) throw new Error('Missing required parameter: query');
      return libraryToolAnswer(q);
    }
    case 'list_files':
      return DT.listFiles(typeof call.arguments?.path === 'string' ? await pathForChat(call.arguments.path, call.context?.conversationId) : call.arguments?.path);
    case 'read_file': {
      const p = requireString(call, 'path');
      if (!p) throw new Error('Missing required parameter: path');
      return DT.readFile(await pathForChat(p, call.context?.conversationId), Number(call.arguments?.offset) || 0);
    }
    case 'write_file': {
      const p = requireString(call, 'path');
      if (!p) throw new Error('Missing required parameter: path');
      const body = arg(call, 'content');
      if (typeof body !== 'string' || !body.trim()) return EMPTY_WRITE;
      return DT.writeFile(await pathForChat(p, call.context?.conversationId), body, { append: call.arguments?.append === true || call.arguments?.append === 'true', conversationId: call.context?.conversationId });
    }
    case 'create_web_page':
      return DT.createWebPage(String(call.arguments?.name ?? 'site'), String(call.arguments?.html ?? ''), call.context?.conversationId);
    case 'open_file': {
      const p = requireString(call, 'path');
      if (!p) throw new Error('Missing required parameter: path');
      return DT.openFile(await pathForChat(p, call.context?.conversationId));
    }
    case 'calendar_events':
      return DT.calendarEvents(Math.max(1, parseInt(String(call.arguments?.days_ahead ?? 7), 10) || 7), Math.max(0, parseInt(String(call.arguments?.days_back ?? 0), 10) || 0));
    case 'add_calendar_event':
      return DT.addCalendarEvent(String(call.arguments?.title ?? 'Event'), String(call.arguments?.start ?? ''), { end: call.arguments?.end, location: call.arguments?.location ?? '' });
    case 'draft_message': {
      const kind = String(call.arguments?.kind ?? 'text');
      const body = String(call.arguments?.body ?? '');
      if (kind !== 'call' && !body.trim()) throw new Error('Missing required parameter: body');
      return DT.draftMessage(kind, body, { to: String(call.arguments?.to ?? ''), subject: String(call.arguments?.subject ?? '') });
    }
    case 'work_in_steps': {
      const job = requireString(call, 'job');
      if (!job) throw new Error('Missing required parameter: job');
      const named = String(call.arguments?.skill ?? '').trim().toLowerCase().replace(/^\//, '');
      if (!named) return require('../../workflows/autoSteps').workInSteps(job, String(call.arguments?.text ?? ''));
      // A skill the chat can use (installed, or its agent's or project's own), done one of its steps at a time. The same
      // lookup as activate_skill, so a skill the prompt offers can always be done in steps too.
      const chat = call.context?.conversationId
        ? require('../../stores/chatStore').useChatStore.getState().conversations.find((item: { id: string }) => item.id === call.context?.conversationId)
        : undefined;
      const skill = (require('../../skills/agentSkills') as typeof import('../../skills/agentSkills')).findChatSkill(chat, named);
      const steps: string[] = skill ? require('../../skills/skillSteps').skillSteps(skill.body) : [];
      if (!skill) throw new Error(`There is no skill called "${named}" that is switched on.`);
      if (steps.length < 2) throw new Error(`The "${named}" skill is not written as steps, so it cannot be done in steps.`);
      return require('../../workflows/autoSteps').workInSteps(job, String(call.arguments?.text ?? ''), { summary: skill.description, steps, resources: skill.resources });
    }
    case 'make_helper': {
      const { saveHelperFromTool } = require('../../workflows/helperFromTool');
      return saveHelperFromTool({ title: String(call.arguments?.title ?? ''), steps: String(call.arguments?.steps ?? ''), summary: String(call.arguments?.summary ?? '') });
    }
    case 'schedule_task': {
      const { createScheduledTask } = require('../../schedule/createFromTool');
      const saved: string = createScheduledTask(call.arguments ?? {}, Date.now(), call.context?.projectId);
      if (!saved.startsWith('Saved the schedule')) return saved; // something was missing: nothing was saved, so nothing is claimed
      const { checkReminders, notificationNote } = require('../../schedule/alarms');
      return `${saved} ${notificationNote(await checkReminders())}`;
    }
    case 'learned_knowledge': {
      const q = requireString(call, 'question');
      if (!q) throw new Error('Missing required parameter: question');
      return require('../../learning/askLearned').askLearned(q, call.context?.projectId);
    }
    case 'standards_check':
    case 'source_updates':
    case 'add_source':
    case 'case_status':
      return handleStandardsTool(call);
    case 'drug_label': {
      const name = requireString(call, 'name');
      if (!name) throw new Error('Missing required parameter: name');
      return require('../../drugs/store').drugLabelsForChat(name);
    }
    case 'make_music':
      return require('../../music/composerAgent').makeMusicForChat(call.arguments ?? {});
    case 'list_maps':
      return require('../../atlasMaps/mapQuery').describeMaps();
    case 'map_places': {
      const num = (v: unknown) => (v === undefined || v === null || String(v).trim() === '' ? undefined : Number(v));
      return require('../../atlasMaps/mapQuery').placesNear({
        query: typeof call.arguments?.query === 'string' ? call.arguments.query : '', lat: num(call.arguments?.lat), lon: num(call.arguments?.lon),
        radiusKm: num(call.arguments?.radius_km), limit: num(call.arguments?.limit),
      });
    }
    case 'my_location': {
      const M = require('../../atlasMaps/maps');
      let fix = M.useMaps.getState().lastFix;
      try {
        const { NativeModules } = require('react-native');
        const fresh = await NativeModules.AtlasDevice?.lastLocation?.();
        if (fresh && (!fix || fresh.time > fix.time)) fix = fresh;
      } catch (skippedError) { /* no permission yet */ logIgnored('handlers.ts line 171')(skippedError); }
      const imperial = M.useMaps.getState().imperial;
      const places = M.useMaps.getState().waypoints;
      if (!fix) return `No GPS position yet. Ask the user to open the Maps screen (Home > Maps) and allow location; GPS works without internet.${places.length ? ' Saved places: '.concat(String(places.map((w: any) => String(w.name).concat(' (', String(M.fmtCoord(w.lat, w.lon)), ')')).join('; '))) : ''}`;
      const age = Math.round((Date.now() - fix.time) / 60000);
      const lines = ['Known: the coordinates, the saved places below, and the nearest large cities (a built-in list, not every town). Do not name airports, roads or landmarks you were not given; for a small town, say the user is near the closest city.', `Position: ${M.fmtCoord(fix.lat, fix.lon)} (decimal ${fix.lat.toFixed(6)}, ${fix.lon.toFixed(6)}), accuracy about ${M.fmtDistance(fix.accuracy, imperial)}, ${age <= 1 ? 'just now' : String(age).concat(' minutes ago')}.`];
      if (fix.altitude > -99999) lines.push(`Altitude: ${imperial ? String(Math.round(fix.altitude * 3.28084)).concat(' ft') : String(Math.round(fix.altitude)).concat(' m')}.`);
      const spot = require('../../atlasMaps/whereAmI').describePlace(fix.lat, fix.lon);
      if (spot) lines.push(`Nearest cities: the user is ${spot.sentence}.`);
      for (const w of places.slice(0, 20)) {
        const b = M.bearingDeg(fix, w);
        lines.push(`${w.name}: ${M.fmtDistance(M.distanceM(fix, w), imperial)} to the ${M.compassName(b)} (bearing ${Math.round(b)}° from true north).`);
      }
      return lines.join('\n');
    }
    case 'remember': {
      const f = requireString(call, 'fact');
      if (!f) throw new Error('Missing required parameter: fact');
      const localReply = call.context?.projectId ? await DT.rememberFact(f, call.context.projectId) : await DT.rememberFact(f);
      return rememberInExternal(f, localReply);
    }
    case 'read_url': {
      const url = requireString(call, 'url');
      if (!url) throw new Error('Missing required parameter: url');
      // If a file on the phone was just read, double-check before anything is sent to the web.
      if (Date.now() - DT.lastFileRead < 10 * 60 * 1000) {
        const ok = await DT.confirm('Open this web page?', `The assistant read a file on your phone and now wants to open:\n\n${url.slice(0, 300)}\n\nOnly allow this if you expected it (a web page could try to trick the assistant into sending your file's contents).`, 'Open');
        if (!ok) return 'The user declined to open this page.';
      }
      return handleReadUrl(url, 4000, call.signal);
    }
    default:
      throw new Error(`Unknown tool: ${call.name}`);
  }
}

/** Asks the loaded model to write short lessons for an installed skill; the person confirms before it is saved. */
async function runImproveSkill(call: ToolCall): Promise<string> {
  const { runImproveSkillTool } = require('../../skills/improveSkillTool') as typeof import('../../skills/improveSkillTool'); // NOSONAR
  const { useChatStore } = require('../../stores/chatStore') as typeof import('../../stores/chatStore'); // NOSONAR
  const convo = useChatStore.getState().conversations.find((c) => c.id === call.context?.conversationId);
  const messages = (convo?.messages ?? [])
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role as string, content: typeof m.content === 'string' ? m.content : '' }));
  const { askActiveModel } = require('../activeModel') as typeof import('../activeModel'); // NOSONAR
  const ask = async (system: string, user: string): Promise<string> => (await askActiveModel([
    { role: 'system', content: system },
    { role: 'user', content: user },
  ])).content;
  return runImproveSkillTool(call.arguments ?? {}, { messages, ask });
}

/** Also saves a remembered fact in the chosen external memory provider. Local memory is already saved, so it is skipped. */
async function rememberInExternal(fact: string, localReply: string): Promise<string> {
  const failed = (reason: string): string =>
    `${localReply}\nThe external memory provider did not save this fact: ${reason}`;
  try {
    const memory = require('../../memory/memoryProviders') as typeof import('../../memory/memoryProviders'); // NOSONAR
    if (memory.useMemoryProviderSettings.getState().provider === 'local') return localReply;
    const outcome = await memory.rememberExternal(fact);
    return outcome.ok ? `${localReply}\n${outcome.note}` : failed(outcome.note || 'the provider gave no reason.');
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error));
  }
}

async function handleWebSearch(query: string): Promise<string> {
  // Atlas: provider chosen on the Tools screen (SearXNG, DuckDuckGo, Exa, Parallel, Tavily, Brave).
  const { results, provider, notes } = await searchWeb(query, braveSearch);
  if (results.length === 0) {
    // Every provider failed: report it as a failure so the model says it could not
    // search, instead of treating it as "nothing exists" (audit C7).
    const failed = notes.filter((n) => !/: no results$/.test(n));
    if (failed.length && failed.length === notes.length) throw new Error(`Search failed (offline or blocked): ${failed.join('; ')}`);
    return `No results found for "${query}".`;
  }
  return `Results from ${provider}:\n\n${results
    .map((r, i) => {
      const heading = r.url ? '['.concat(String(r.title), '](', String(r.url), ')') : r.title;
      return String(i + 1).concat('. ', String(heading), '\n   ', String(r.snippet));
    })
    .join('\n\n')}`;
}


/**
 * Safe math expression evaluator using recursive descent parsing.
 * Supports: +, -, *, /, %, ^ (exponentiation), parentheses, decimals.
 * No dynamic code execution (no eval/new Function).
 */

function handleCalculator(expression: string): string {
  const sanitized = expression.replaceAll(/\s/g, '');
  if (!/^[0-9+\-*/().,%^]+$/.test(sanitized)) {
    throw new Error('Invalid expression: only numbers and basic operators (+, -, *, /, ^, %, parentheses) are allowed');
  }

  const result = evaluateExpression(sanitized);

  if (typeof result !== 'number' || !Number.isFinite(result)) {
    throw new TypeError('Expression did not evaluate to a finite number');
  }

  return `${expression} = ${result}`;
}

function handleGetDatetime(timezone?: string): string {
  const now = new Date();
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'long',
    ...(timezone ? { timeZone: timezone } : {}),
  };
  try {
    const formatted = new Intl.DateTimeFormat('en-US', options).format(now);
    const isoString = now.toISOString();
    return `Current date and time: ${formatted}\nISO 8601: ${isoString}\nUnix timestamp: ${Math.floor(now.getTime() / 1000)}`;
  } catch {
    // Invalid timezone fallback
    const formatted = now.toString();
    return `Current date and time: ${formatted}\nNote: requested timezone "${timezone}" was invalid, showing device local time.`;
  }
}

async function collectDeviceSection(
  label: string, fetcher: () => Promise<string>,
): Promise<string> {
  try { return await fetcher(); } catch { return `${label}: unavailable`; }
}

async function handleGetDeviceInfo(infoType = 'all'): Promise<string> {
  // Anything that is not one of the sections answers with all of them, never with nothing.
  const type = ['memory', 'storage', 'battery'].includes(infoType) ? infoType : 'all';
  const parts: string[] = [];

  if (type === 'all' || type === 'memory') {
    parts.push(await collectDeviceSection('Memory', async () => {
      const total = await DeviceInfo.getTotalMemory();
      const used = await DeviceInfo.getUsedMemory();
      return `Memory:\n  Total: ${formatBytes(total)}\n  Used: ${formatBytes(used)}\n  Available: ${formatBytes(total - used)}`;
    }));
  }

  if (type === 'all' || type === 'storage') {
    parts.push(await collectDeviceSection('Storage', async () => {
      const free = await DeviceInfo.getFreeDiskStorage();
      const total = await DeviceInfo.getTotalDiskCapacity();
      return `Storage:\n  Total: ${formatBytes(total)}\n  Free: ${formatBytes(free)}`;
    }));
  }

  if (type === 'all' || type === 'battery') {
    parts.push(await collectDeviceSection('Battery', async () => {
      const level = await DeviceInfo.getBatteryLevel();
      const charging = await DeviceInfo.isBatteryCharging();
      return `Battery: ${Math.round(level * 100)}%${charging ? ' (charging)' : ''}`;
    }));
  }

  if (type === 'all') {
    parts.push(
      `Device: ${DeviceInfo.getBrand()} ${DeviceInfo.getModel()}`,
      `OS: ${Platform.OS} ${DeviceInfo.getSystemVersion()}`,
    );
  }

  return parts.join('\n\n');
}

/** Block SSRF: reject private/loopback/link-local/cloud-metadata URLs. */
const SKIP_TEXT_TAGS = new Set(['script','style','nav','header','footer','aside','noscript','iframe','form','button','figure','picture','img','video','audio','svg','canvas']);
const MAX_TEXT_NODES = 80_000;
const MAX_TEXT_DEPTH = 80;

function nodeToText(node: any, budget = { nodes: 0 }, depth = 0): string {
  budget.nodes += 1;
  if (budget.nodes > MAX_TEXT_NODES || depth > MAX_TEXT_DEPTH) return '';
  if (node.nodeType === 3) return node.text ?? '';
  const tag = (node.tagName ?? '').toLowerCase();
  if (SKIP_TEXT_TAGS.has(tag)) return '';
  const children = (node.childNodes ?? []).map((child: any) => nodeToText(child, budget, depth + 1)).join('');
  if (['h1','h2','h3'].includes(tag)) return `\n\n## ${children.trim()}\n`;
  if (tag === 'h4' || tag === 'h5' || tag === 'h6') return `\n\n### ${children.trim()}\n`;
  if (tag === 'p') return `\n\n${children.trim()}`;
  if (tag === 'li') return `\n- ${children.trim()}`;
  if (tag === 'br') return '\n';
  if (tag === 'blockquote') return `\n> ${children.trim()}\n`;
  if (tag === 'code' || tag === 'pre') return `\`${children.trim()}\``;
  return children;
}

function htmlToMarkdown(html: string): string {
  const root = parseBoundedHtml(html);

  // strip boilerplate
  ['script','style','nav','header','footer','aside','noscript','iframe','form','button'].forEach(
    tag => root.querySelectorAll(tag).forEach((el: any) => el.remove()),
  );

  // prefer semantic content containers
  const content = root.querySelector('article')
    ?? root.querySelector('[role="main"]')
    ?? root.querySelector('main')
    ?? root.querySelector('.post-content, .article-body, .entry-content, .content')
    ?? root.querySelector('body')
    ?? root;

  return nodeToText(content, { nodes: 0 }, 0)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Read a web page as plain text (used by the daily briefing too). */
export async function readPage(rawUrl: string, maxChars = 4000): Promise<string> { return handleReadUrl(rawUrl, maxChars); }

async function handleReadUrl(rawUrl: string, MAX_CHARS = 4000, signal?: AbortSignal): Promise<string> {
  // Strip surrounding quotes/angle brackets that models sometimes emit
  let url = rawUrl.trim();
  while (url.length > 0 && '"\'<> '.includes(url[0])) url = url.slice(1);
  while (url.length > 0 && '"\'<> '.includes(url[url.length - 1])) url = url.slice(0, -1);
  if (!/^https?:\/\//i.test(url)) throw new Error('Invalid URL: must start with http:// or https://');
  if (isBlockedUrl(url)) throw new Error('Blocked: cannot fetch private/local network URLs');
  url = forceHttps(url);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  signal?.addEventListener?.('abort', () => controller.abort());
  try {
    // On-device fetch + parse (privacy-preserving — no third-party proxy). Every DNS answer and redirect hop
    // is checked by the same public-address rules as the browser tools (audit D04).
    const response = await fetchPublicUrl(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'Accept': 'text/html, text/plain, */*',
      },
    }, { resolveDns: true });
    // A public page can redirect to a private address: refuse what came from there.
    if (response.url && isBlockedUrl(response.url)) throw new Error('Blocked: the page redirected to a private or local network address');
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    const html = await readResponseTextCapped(response);
    const text = htmlToMarkdown(html);

    if (!text) return `The page at ${url} returned no readable content.`;

    return text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n\n[Content truncated]` : text;
  } catch (e: any) {
    logger.error(`[Tools] read_url FAILED (${e?.name || 'Error'})`);
    throw e;
  } finally { clearTimeout(timeout); }
}

async function handleSearchKnowledgeBase(query: string, projectId?: string): Promise<string> {
  if (!projectId) return 'No project context. Knowledge base requires an active project.';
  const { ragService } = require('../rag'); // NOSONAR
  const result = await ragService.searchProject(projectId, query);
  if (result.chunks.length === 0) return `No results found for "${query}" in the knowledge base.`;
  return result.chunks
    .map((c: RagSearchResult, i: number) => `[${i + 1}] ${c.name} (part ${c.position + 1}):\n${c.content}`)
    .join('\n\n---\n\n');
}

/** The names of the enabled documents in a project (empty outside a project), for comparing a found page with what is held. */
async function heldDocumentNames(projectId?: string): Promise<string[]> {
  if (!projectId) return [];
  const docs = await require('../rag').ragService.getDocumentsInScope(projectId); // NOSONAR
  return docs.filter((d: { enabled?: boolean }) => d.enabled).map((d: { name: string }) => d.name);
}

/** The tools that look at the standard-setters' and the government's own sites: the latest accounting standards, newer tax sources, and adding one to the project. */
async function handleStandardsTool(call: ToolCall): Promise<string> {
  const web = async (q: string) => (await searchWeb(q, braveSearch)).results;
  if (call.name === 'standards_check') {
    const topic = requireString(call, 'topic');
    if (!topic) throw new Error('Missing required parameter: topic');
    return require('../../standards/lookup').standardsCheck(topic, web); // NOSONAR
  }
  if (call.name === 'case_status') {
    const name = requireString(call, 'case');
    if (!name) throw new Error('Missing required parameter: case');
    return caseStatus(name, web);
  }
  const projectId = call.context?.projectId;
  const held = await heldDocumentNames(projectId);
  const proj = projectId ? require('../../stores/projectStore').useProjectStore.getState().getProject(projectId) : undefined; // NOSONAR
  const res = resolverFor(profileFor(proj?.profileId, proj?.customProfile, held));
  if (call.name === 'source_updates') {
    const source = requireString(call, 'source');
    if (!source) throw new Error('Missing required parameter: source');
    return findUpdates(source, held, { search: web, res });
  }
  const url = requireString(call, 'url');
  if (!url) throw new Error('Missing required parameter: url');
  if (!projectId) return 'This chat is not in a project, so there is nowhere to add the source.';
  return addSource(url, {
    held, res, confirm: DT.confirm, fetchPage: (u) => handleReadUrl(u, 120000, call.signal),
    save: async (name, text) => { await require('../rag').ragService.saveProjectNote({ projectId, name, text, mode: 'replace' }); }, // NOSONAR
  });
}

async function handleUpdateProjectDocument(p: { name: string; content: string; mode?: string; projectId?: string; signal?: AbortSignal }): Promise<string> {
  if (!p.projectId) return 'This chat is not in a project, so there is no shared document to update.';
  const mode = p.mode === 'replace' ? 'replace' : 'append';
  const { ragService } = require('../rag'); // NOSONAR
  if (p.signal?.aborted) throw new Error('The update was cancelled, so nothing was written.'); // no writes after a timeout or cancel
  await ragService.saveProjectNote({ projectId: p.projectId, name: p.name, text: p.content, mode });
  return `${mode === 'replace' ? 'Rewrote' : 'Added to'} the project document "${p.name}". Every chat in this project can now use it.`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

registerWebPageReader(readPage);
