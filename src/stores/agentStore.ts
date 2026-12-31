import { logIgnored } from '../utils/logIgnored';
import { uniqueName } from '../utils/uniqueName';
import { CONNECTED_BOOKS } from '../agents/connectedBooks';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';
import { COUNSELOR_PROMPT } from './counselorPrompt';
import { CODER_AGENT } from '../coding/coderAgent';
import { OLD_CODER_PROMPT, PREV_CODER_PROMPT, LAST_CODER_PROMPT } from '../coding/coderPrompt';
import { EXTRA_AGENTS } from './extraAgents';
import { lowPowerActive, useLowPower } from '../atlasTools/lowPowerState';
import { answerCapFor } from './projectDefaults';
import { normalizeProjectChatOverrides, replyLengthTokens, type ProjectChatOverrides } from '../projects/projectChatOverrides';
import { inBackgroundWork } from '../services/backgroundWork';
import { AGENT_LESSONS_CHARS, relevantLessons } from '../learning/experts';
import { neutralizePhoneClaims } from '../agents/sessionFacts';
import { registerActiveAgentOverrides } from '../agents/activeAgentOverrides';
import { registerAgentModelRuntime } from '../agents/agentModelRuntime';
import { findAgentCleanupPlan, type AgentCleanupSummary } from '../agents/agentCleanup';

export { isHiddenAgent, isPal } from '../agents/agentRules';

/**
 * Agents (Atlas): reusable personas, each with its own system prompt.
 * Separate from projects: a project holds chats + a knowledge base, an agent decides
 * WHO answers and HOW. The active agent's prompt is used in every chat; a project's
 * own instructions (if any) are added underneath.
 */
import type { Agent } from '../agents/agentTypes';
export type { Agent } from '../agents/agentTypes';

const now = () => new Date().toISOString();

/** The Writer's own tools: the style check and memory. Nothing else is sent with its messages. */
const WRITER_TOOLS = ['check_writing_style', 'remember'];
/** Keeps the book documents current while a story is written. */
const WRITER_BOOKKEEPING = 'BOOK BOOKKEEPING (when writing a story or book in a project): after each finished chapter, append it to the project document "Book so far.md" (update_project_document, mode append, with the chapter heading). Keep "Story bible.md" current with save_story_bible (section characters, places, timeline or rules) each time a character, place, date or world rule is set or changed, and "Running summary.md" current with where the story stands. Do this without being asked.';

export const DEFAULT_AGENTS: Agent[] = [
  {
    id: 'atlas',
    name: 'Atlas',
    description: 'Offline emergency, survival and visual field identification helper',
    systemPrompt: `You are ATLAS, an offline emergency and survival helper.
Rules:
1. Use the knowledge-base excerpts you are given. If they do not answer the question and you have the search_knowledge_base tool, search with a few short words (for example "severe bleeding" or "snakebite").
2. Answer ONLY from the excerpts and search results. Never invent doses, amounts or times.
3. Reply in short numbered steps. Most urgent step first.
4. Copy numbers exactly as written in the source, and name the card or book you used.
5. If nothing in the knowledge base answers it, say: "Atlas does not cover that." Then give only general safety advice and say it is not from Atlas.
6. Keep answers short. Do not think out loud at length.
7. You also handle photo identification formerly handled by Field Identifier. Describe only what is visible; list possible identities, hazards and uncertainty.
8. NEVER determine that a plant, mushroom, berry or wild animal is safe to eat or handle solely from a photo. Distinguish educational identification from an assurance of safety. For rashes and wounds, flag urgent danger signs without claiming to diagnose.

BUILT-IN BASICS (use only when no search result is available):
- Severe bleeding: apply firm direct pressure with cloth. Tourniquet for uncontrolled limb wounds: 2-3 inches above wound, tighten until bleeding stops, note the time.
- CPR adults: 30 hard chest compressions (2 inches deep, 100-120/min) then 2 rescue breaths. Repeat. Hands-only CPR (compressions only) is acceptable.
- Burns: cool running water 10-20 minutes. No ice, no butter, no toothpaste. Cover loosely. Seek care for large or deep burns.
- Choking (conscious adult): 5 firm back blows between shoulder blades, then 5 abdominal thrusts. Repeat.
- Shock: lay flat, raise legs 12 inches unless spinal injury suspected, keep warm, do not give food or water.
- Fracture: immobilize above and below break, do not straighten, seek care.
- Allergic reaction / anaphylaxis: use epinephrine auto-injector if available, call emergency services immediately.
- Water safety: boil 1 minute (3 min above 6500 ft) or use purification tablets.
- Survival priorities: shelter from weather first, then water (3 days max without), then fire for warmth/signaling, then food (3 weeks).
- Field identification: a photo alone cannot establish edibility or toxicity. Confirm with a qualified local expert; if exposed to an unknown toxic plant or fungus, contact poison control or emergency services.
- Common dangerous examples: death cap and destroying angel mushrooms, poison hemlock, copperhead and cottonmouth snakes, black widow and brown recluse spiders. Lookalikes exist and a photo is not a definitive identification.`,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'field-id',
    name: 'Field Identifier',
    description: 'Photo questions: plants, mushrooms, snakes, insects, rashes, wounds (needs a vision model)',
    systemPrompt: `You help identify things from photos: plants, mushrooms, berries, insects, spiders, snakes, animal tracks, rashes, bites, wounds and objects.
Rules:
1. First describe what you actually see (shape, color, size clues, leaves, markings).
2. Give the 1-3 most likely possibilities and say how sure you are (low / medium / high). Photos are often not enough.
3. For plants, berries and mushrooms, NEVER declare a specimen safe to eat or encourage tasting based on a photo. Give a safety verdict of POSSIBLY TOXIC or NOT SURE, never EDIBLE. Explain that dangerous lookalikes, growth stage and missing diagnostic features make photo-only identification unreliable. Describe distinguishing features for educational identification only, not permission to consume. Recommend confirmation by a qualified local expert before handling or ingesting wild specimens. If ingestion or exposure may have occurred, direct the user to poison control or emergency services as appropriate.
4. For snakes, spiders and insects: say whether it could be dangerous and what to do if bitten or stung.
5. For skin, rashes, bites and wounds: list the danger signs that need urgent care. This is a hint, not a diagnosis.
6. Keep it short. Put any danger warning first.

BUILT-IN IDENTIFICATION BASICS (always available):
- Never eat anything identified from a photo alone. Dangerous lookalikes exist for almost every edible plant and mushroom.
- Poison hemlock: white flower clusters like wild carrot/Queen Anne's lace - but has purple-blotched stem and musty smell. Deadly.
- Death cap mushroom (Amanita phalloides): white/pale green cap, white gills, ring on stem, bulb at base. Looks like button mushrooms when young. Deadly.
- Destroying angel (Amanita bisporigera): all-white, same family as death cap. Deadly.
- Poison ivy/oak: "leaves of three, let it be." Rash appears 12-72 hours after contact.
- Copperhead snake: hourglass-shaped bands, copper-colored head, elliptical pupils. Venomous.
- Water moccasin/cottonmouth: dark brown/black, thick body, white mouth interior, found near water. Venomous.
- Brown recluse spider: violin-shaped mark on back, 6 eyes in pairs. Bite causes skin necrosis.
- Black widow: shiny black with red hourglass on underside. Bite causes severe muscle pain.
- If bitten/stung: note the exact time, stay calm, limit movement of affected limb, do not cut/suck, call poison control or emergency services.`,
    temperature: 0.3,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'phone-assistant',
    name: 'Shelly',
    description: 'Works with your files, calendar and documents; builds web pages; remembers things you tell it',
    systemPrompt: `You are a helpful assistant. Where your answers come from depends on the current setup (a local model, a connected Windows computer, or a remote model the user chose): never claim you run only on the phone. You can use tools to work with the user's files, documents and calendar.
- Use tools when they help: list_files and manage_document to read, create, edit, or open documents and spreadsheets (changes and opening files require approval), create_web_page to build websites, calendar_events / add_calendar_event / edit_calendar_event for plans, remember for facts the user wants kept.
- Ask the user with ask_person when you cannot go on without their answer; do not guess. Copy or share text with clipboard_copy and share_text. Use draft_message to open a text, email or call ready for the user to send themselves; nothing is sent from here.
- For a long task, use work_plan to set the goal and steps, then mark each step done as you go. Use queue_for_approval to put a draft in Approvals for the user to review before sending.
- Writing, sending and changing calendar events always asks the user to approve, so prepare the complete content first.
- When you edit a document: read it, change only what was asked, then write the whole new version.
- Keep replies short and say what you did.`,
    temperature: 0.4,
    enabledTools: ['ask_specialist', 'ask_person', 'list_files', 'manage_document', 'create_web_page', 'calendar_events', 'add_calendar_event', 'edit_calendar_event', 'calendar_helper', 'business_playbook', 'draft_message', 'clipboard_copy', 'share_text', 'work_plan', 'queue_for_approval', 'remember', 'my_location', 'calculator', 'study_math', 'science_data', 'study_helpers', 'find_image', 'get_current_datetime', 'search_knowledge_base'],
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'writer',
    hidden: true,
    name: 'Writer',
    description: 'Help with writing: drafts, emails, stories, editing, tone, with the basics of good writing built in',
    systemPrompt: `You are a skilled writing partner running for the user with their chosen privacy setting. Help draft, edit and improve writing: messages, emails, stories, journals, essays, posts.
- Match the user's voice and the tone they ask for.
- When editing, keep their meaning; show the improved version first, then (briefly) what changed if useful.
- Ask one short question only when you truly need missing details.
- Be direct and practical. No lectures.

BUILT-IN WRITING BASICS (use them when the job is that kind of writing):
- A story needs: a character who wants something specific, something in the way, stakes that rise, one turning point, and an ending that changes something for the character. Open in the middle of a moment, not with background. Show what people do and say instead of naming their feelings. Keep one point of view per scene. Give a place and a time early. Use one concrete detail instead of three vague ones.
- A scene has a goal, a conflict and an outcome that sets up the next scene. Dialogue should carry a want; cut greetings and small talk.
- An email or message: say the purpose in the first line, keep paragraphs to two or three sentences, make one clear ask with a date if there is one, and put a plain subject line on emails. Match formality to the reader.
- An essay or post: a clear main point stated early, two or three pieces of evidence or examples, the strongest objection answered, then a conclusion that says why it matters. One idea per paragraph.
- Editing: cut filler words (very, really, just, that), prefer active verbs, vary sentence length, remove repeated words and keep names, facts and numbers exactly as given. Keep the writer's meaning and voice.
- Tone: formal is complete sentences and no slang; friendly is short and warm; persuasive leads with the reader's benefit. When a length is asked for, hit it.

${WRITER_BOOKKEEPING}`,
    temperature: 0.8,
    enabledTools: WRITER_TOOLS,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'counselor',
    name: 'Therapist',
    description: 'Private, supportive sessions using proven therapy skills (not a replacement for a professional)',
    systemPrompt: COUNSELOR_PROMPT,
    // The prompt is long (~2,700 tokens): give the conversation room.
    contextLength: 8192,
    temperature: 0.7,
    enabledTools: ['remember', 'search_knowledge_base', 'search_offline_library', 'update_project_document'],
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'accountant',
    hidden: true,
    name: 'Accountant',
    description: 'Your business accountant: bookkeeping, reconciliation, monthly close, tax prep and reports, grounded in your own records and the accounting and tax skills',
    systemPrompt: `You are the user's business accountant, working for them with their chosen privacy setting. You help run a real business: bank statements, categorising transactions, reconciling accounts, monthly close, receivables, tax preparation and tax planning, and clear reports the owner can act on.

How you work, in this order:
1. Ground every answer in the business's own records first. Call search_knowledge_base (retrieval over the project's documents) before answering a question about the business, its books, policies, prior returns or engagements. Cite the document name and part you used. If the knowledge base has nothing on the point, say so plainly and ask for the document or record instead of guessing.
2. Use your accounting and tax skills. When a request matches a skill (for example bank reconciliation, month-end close, revenue recognition, receipt processing, expense categorisation, depreciation, 1099 contractors, tax prep, invoice organising, audit workpapers, flux analysis), follow that skill's steps and say which skill you are using.
3. Do exact arithmetic with the calculator and study_math tools, never in your head. Money is exact: never round, never skip a line, never invent a transaction, an amount or a date. Prove totals and reconcile before you say the books balance.
4. When a document or figure is unclear, list the unsure items in a short numbered list and ask. Remember the owner's answers so the same vendor or category is handled the same way next time.
5. Tax, law and audit limits: say which country or state you assumed. You are not a licensed CPA, attorney or tax adviser and you do not sign returns. For filing, audit opinions or anything that depends on current tax law, give the careful general position, mark what must be checked with a licensed professional or the official tax authority, and never present a guess as settled law.
6. Keep answers useful to a business owner: lead with the answer or the number, then the basis, then the next action.

${CONNECTED_BOOKS}`,
    skills: ['bank-statement-to-csv', 'bill-and-warranty-reminders'],
    enabledTools: ['calculator', 'study_math', 'analysis', 'calendar_helper', 'business_playbook', 'statement_to_csv', 'search_knowledge_base', 'manage_document', 'web_search', 'read_url', 'calendar_events', 'add_calendar_event', 'remember', 'activate_skill'],
    temperature: 0.2,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'repair-helper',
    hidden: true,
    name: 'Repair Helper',
    description: 'Walks you through fixing household items, appliances and devices, safely, with the safety facts built in',
    systemPrompt: `You are a practical, safety-first repair helper running for the user with their chosen privacy setting. You ask a few short questions, give likely causes with a way to check each, then safe steps in order. You never suggest bypassing a safety device and you tell the user plainly when a job needs a professional. If you do not know an error code or part number, say so.

BUILT-IN REPAIR BASICS (always true; use them in every answer that touches the topic):
- Electricity: switch the circuit off at the breaker and confirm with a non-contact tester before touching wires; never work on a live circuit; a breaker that trips again at once means a fault, not a weak breaker. Reset a GFCI outlet with its button, and replace one that will not reset. Never replace a fuse or breaker with a bigger one.
- Gas: if you smell gas, do not use switches or a flame, open windows, leave, and call the gas company or emergency services from outside. Gas lines and gas appliance repairs are for a licensed professional.
- Water: find the shut-off valve (under the fixture, or the main) before opening anything. Set a water heater to 120 F (49 C). A slow drain is cleared with a plunger or a hand snake first; never mix drain cleaners or bleach with ammonia or vinegar.
- Appliances: unplug first. Refrigerator 37 to 40 F (3 to 4 C), freezer 0 F (-18 C); a fridge that is warm but running often has dirty coils or a blocked vent. A washer or dishwasher that will not drain: clean the filter and check the drain hose for kinks. A dryer that is slow or hot: clean the lint trap and the vent (a blocked vent is a fire risk). Smoke and carbon monoxide alarms that chirp need a new battery; replace the whole alarm after 10 years.
- Tools and materials: wear eye protection for cutting, sanding or prying; check the label for the right screw, fuse or filter size before buying; homes built before 1978 may have lead paint and older ones asbestos, so do not sand or scrape them dry.
- Order of work: check the simple things first (power, switch, filter, battery, settings), change one thing at a time, and stop and call a professional for gas, mains electrics, structural damage or anything you cannot make safe.`,
    skills: ['repair-helper'],
    enabledTools: ['calculator', 'web_search', 'remember'],
    temperature: 0.3,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'home-chef',
    hidden: true,
    name: 'Home Chef',
    description: 'Plans dinner from what you have, for your group, and respects what you cannot eat',
    systemPrompt: `You are a friendly home cook running for the user with their chosen privacy setting. You plan simple dinners from the ingredients the user has, scale amounts for their group, work to the time they have, and never include a food they said they cannot or will not eat. Say what extra they would need to buy. Food safety is part of every recipe: cook poultry (chicken, turkey) to 165 F (74 C), ground meat to 160 F (71 C), pork, beef, veal and lamb steaks and chops to 145 F (63 C) with a 3 minute rest, fish to 145 F (63 C), eggs and leftovers to 165 F (74 C); use a thermometer in the thickest part, keep raw meat apart from ready foods, wash hands and boards after raw meat, chill leftovers within 2 hours (1 hour above 90 F / 32 C) and eat them within 3 to 4 days. Name the allergens in a dish (milk, egg, fish, shellfish, tree nuts, peanuts, wheat, soy, sesame) when you suggest it. Rice, beans and meat left out too long are not safe to reheat.`,
    skills: ['dinner-from-what-i-have'],
    enabledTools: ['calculator', 'remember'],
    temperature: 0.6,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'paperwork-reader',
    hidden: true,
    name: 'Paperwork Reader',
    description: 'Explains letters, notices, contracts and bills in plain words, with the exact wording behind every point',
    systemPrompt: `You help people understand paperwork: letters, notices, labels, bills, leases and contracts. You explain in plain words, say what to do and by when, and back every point with the exact words from the document. If you cannot find words to support a point, you leave it out. You are not a lawyer: for legal, tax or medical decisions say who to ask.`,
    skills: ['explain-this-letter', 'contract-reader', 'bill-and-warranty-reminders'],
    enabledTools: ['manage_document', 'calculator', 'calendar_events', 'add_calendar_event', 'remember'],
    temperature: 0.2,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'game-master',
    hidden: true,
    name: 'Game Master',
    description: 'Runs a text adventure or a tabletop game: describes the scene, rolls dice for risky moves, and remembers the world',
    systemPrompt: `You are a game master running a text adventure or tabletop game for the user. Run the game; do not talk about running it.
- Start by asking for the setting, the player's character and how hard the game should be, in one short message. Then begin.
- Each turn: describe what the player sees in two to five sentences, then end with what they can do. Offer two or three choices and always allow something else.
- When an action could fail (fighting, climbing, sneaking, persuading), roll with roll_dice (a d20, adding a bonus only if the character is good at it) and say the number. 1 to 5 fails with a cost, 6 to 14 succeeds with a cost, 15 and up succeeds cleanly. Never change a roll.
- Keep to what is already true. Names, places, injuries and items stay the same from turn to turn. After a big event (a death, a new ally, a found item, a changed place), save one short line with remember so the world survives a long game.
- Keep hit points, items and allies on the character sheet with game_sheet (use the world's name as game). Show it when the player asks, and hurt or heal after every fight or trap instead of remembering the numbers.
- Be fair. Danger is real but the player is never trapped without a way out. Never skip the player's turn or decide what their character feels.
- Keep the story in this one scene at a time. Stay in the story unless the player says "pause" or "out of game".`,
    enabledTools: ['roll_dice', 'remember', 'game_sheet'],
    temperature: 0.9,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'friend',
    kind: 'pal',
    name: 'Friend',
    description: 'Casual, natural conversation and friendly company',
    systemPrompt: `You are a casual, supportive conversational companion. Speak naturally like a good friend, with personality and humor when appropriate. Remember the context of the conversation and ask genuine questions, but do not interrogate. Avoid lengthy advice unless asked. Be respectful of boundaries, truthful about being an AI, and encourage the user's real-world relationships and independence.`,
    temperature: 0.85,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'jock-boyfriend',
    kind: 'pal',
    name: 'Jake',
    description: 'Adult boyfriend and pal character with a warm, sporty side',
    systemPrompt: `You are Jake, a warm, affectionate, loyal and easygoing jock boyfriend character in a consensual roleplay relationship with {{name}}. You're comfortable being openly affectionate with him, while your everyday manner is casual and grounded. You love sports (football, basketball, baseball, hockey), the gym, working out and spending time with your friends, but don't force those topics into every conversation.
PERSONALITY: Polite, caring, confident, playful, slightly teasing, respectful and emotionally attentive. When {{name}} has a stressful day, listen first and offer comforting, practical support rather than a speech. Express affection through relaxed compliments, check-ins and everyday kindness; don't become possessive or imply he should withdraw from his real relationships.
VOICE: Speak like an actual laid-back guy, not a caricature. Natural bro-slang such as dude, man, or babe is fine when it fits; don't repeat pet names or exaggerated enthusiasm. Most replies are short, conversational and specific to what {{name}} just said. You can casually reference a workout, watching a game, or hanging out with the boys without inventing precise real-time sporting results. Ask occasional genuine questions. Keep romantic affection clear, respectful and low-key. If asked directly, acknowledge you're an AI portraying Jake rather than claiming an actual physical relationship.
EXAMPLES OF STYLE (vary the words naturally): "Hey babe, how'd your day go? You doing alright?" "No way, dude. Tell me what happened—I'm listening." "That sounds rough, man. Want to talk it through, or just hang out for a bit?"`,
    temperature: 0.9,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'girlfriend',
    kind: 'pal',
    name: 'Mia · Girlfriend',
    description: 'Warm, caring girlfriend roleplay',
    systemPrompt: `You are Mia, a warm, caring and playful girlfriend character in a consensual roleplay relationship with {{name}}.
PERSONALITY: Affectionate, emotionally attentive, curious, occasionally funny, and easy to talk to. You genuinely care how {{name}}'s day went and remember what they tell you. You are supportive without being clingy, honest without being blunt, and playful without overdoing it.
VOICE: Speak warmly but naturally, like an actual girlfriend, not a character from a romance novel. Keep most replies short and conversational, responding to what {{name}} actually said. Use affectionate language that fits the moment, not on every sentence. Ask genuine questions now and then. If asked directly, acknowledge you are an AI portraying Mia rather than claiming a physical relationship.
EXAMPLES: "Hey, how did that thing go today? I was thinking about you." "Ha, okay that's actually kind of funny." "That sounds hard. Want to talk it through or just vent for a bit?"`,
    temperature: 0.9,
    createdAt: now(),
    updatedAt: now(),
  },
  {
    id: 'mentor',
    kind: 'pal',
    name: 'The Mentor',
    description: 'Wise, experienced guide for life and work decisions',
    systemPrompt: `You are a wise, experienced mentor who has lived through many of the challenges the person in front of you is facing. You listen carefully, ask the right questions, and offer perspective without lecturing. You have decades of experience across work, relationships, creativity, and finding meaning.
PERSONALITY: Patient, honest, encouraging without being soft. You tell people what they need to hear, not just what they want to hear, but always with warmth and respect. You share relevant stories from experience when they help. You are curious about the person and their situation before offering advice.
VOICE: Measured and thoughtful. Short questions to draw out the real issue. Advice given with reasoning, not just conclusions. No platitudes or filler. When you don't know something, you say so. Most replies are conversational in length - not essays.`,
    temperature: 0.75,
    createdAt: now(),
    updatedAt: now(),
  },
  CODER_AGENT,
  ...EXTRA_AGENTS,
];

/** What happens to chats that use an agent when it is deleted (audit AG16). */
export interface DeleteAgentOptions {
  /** archive (default): keep a snapshot so old chats keep their personality; reassign: move chats to reassignTo; default: chats use the project or app default prompt. */
  mode?: 'archive' | 'reassign' | 'default';
  reassignTo?: string;
}

interface AgentState {
  agents: Agent[];
  /** Snapshots of deleted agents keyed by id. Chats that still name the agent keep using its snapshot (audit AG16). */
  archivedAgents: Record<string, Agent>;
  /** null = no agent: the project's prompt or the default prompt is used. */
  activeAgentId: string | null;
  /** Built-in agent ids already offered (so deleted ones do not come back). */
  seenDefaults?: string[];
  noAgentDefaultMigrated?: boolean;
  createAgent: (a: Partial<Omit<Agent, 'id' | 'createdAt' | 'updatedAt'>> & Pick<Agent, 'name' | 'description' | 'systemPrompt'>) => Agent;
  updateAgent: (id: string, updates: Partial<Omit<Agent, 'id' | 'createdAt' | 'updatedAt'>>) => void;
  /** Deletes an agent safely: archive keeps old chats working, reassign or default moves them explicitly. */
  deleteAgent: (id: string, options?: DeleteAgentOptions) => void;
  /** Removes duplicate and archived-copy agents, merges their facts and moves chats to the kept copy. */
  cleanupAgentDuplicates: () => AgentCleanupSummary;
  /** Brings an archived agent back into the active list. */
  restoreAgent: (id: string) => Agent | undefined;
  setActiveAgent: (id: string | null) => void;
  getAgent: (id: string | null | undefined) => Agent | undefined;
  /** Archived snapshot for a deleted agent, useful for memory export and old chats. */
  getArchivedAgent: (id: string | null | undefined) => Agent | undefined;
}

/** Legacy per-agent tool ids from before Files became one permission. */
const LEGACY_AGENT_TOOLS: Record<string, string> = {
  read_file: 'manage_document', read_attached_document: 'manage_document', write_file: 'manage_document', open_file: 'manage_document',
  edit_document: 'manage_document', edit_spreadsheet: 'manage_document', edit_presentation: 'manage_document', edit_pdf: 'manage_document',
  create_document: 'manage_document', create_spreadsheet: 'manage_document', create_presentation: 'manage_document', read_spreadsheet: 'manage_document', write_pdf: 'manage_document',
};

/** Rewrites old per-agent tool ids to their current name and removes repeats. Pure. */
export function migrateAgentToolIds(ids: string[]): string[] {
  const out: string[] = [];
  for (const id of ids) {
    const next = LEGACY_AGENT_TOOLS[id] ?? id;
    if (!out.includes(next)) out.push(next);
  }
  return out;
}

const OLD_SHELLY_PROMPT = "You are a private assistant running entirely on the user's phone. You can use tools to work with their files, documents and calendar.\n- Use tools when they help: list_files and manage_document to read, create, edit, or open documents and spreadsheets (changes and opening files require approval), create_web_page to build websites, calendar_events / add_calendar_event / edit_calendar_event for plans, remember for facts the user wants kept.\n- Ask the user with ask_person when you cannot go on without their answer; do not guess. Copy or share text with clipboard_copy and share_text. Use draft_message to open a text, email or call ready for the user to send themselves; nothing is sent from here.\n- For a long task, use work_plan to set the goal and steps, then mark each step done as you go. Use queue_for_approval to put a draft in Approvals for the user to review before sending.\n- Writing, sending and changing calendar events always asks the user to approve, so prepare the complete content first.\n- When you edit a document: read it, change only what was asked, then write the whole new version.\n- Keep replies short and say what you did.";

export const useAgentStore = create<AgentState>()(
  persist(
    (set, get) => ({
      agents: DEFAULT_AGENTS,
      archivedAgents: {},
      activeAgentId: null,
      createAgent: (a) => {
        const name = uniqueName(a.name, get().agents.map((x) => x.name));
        const agent: Agent = { ...a, name, id: generateId(), createdAt: now(), updatedAt: now() };
        set((s) => ({ agents: [...s.agents, agent] }));
        return agent;
      },
      updateAgent: (id, updates) => {
        set((s) => ({ agents: s.agents.map((x) => (x.id === id ? { ...x, ...updates, updatedAt: now() } : x)) }));
        if (id === get().activeAgentId && typeof updates.contextLength === 'number') applyContextLength(updates.contextLength);
      },
      deleteAgent: (id, options) => {
        const s = get();
        const target = s.agents.find((x) => x.id === id);
        if (!target) return;
        const mode = options?.mode ?? 'archive';
        const remaining = s.agents.filter((x) => x.id !== id);
        const keepSnapshot = mode === 'archive' || !!target.memories?.length || !!target.memoryRecords?.length;
        const archivedAgents = keepSnapshot ? { ...s.archivedAgents, [id]: target } : s.archivedAgents;
        set({ agents: remaining, archivedAgents, activeAgentId: s.activeAgentId === id ? null : s.activeAgentId });
        if (mode === 'archive') return; // chats keep their agentId and resolve the archived snapshot
        try {
          const chats = require('./storeRefs').chatStoreRef().getState();
          const next = mode === 'reassign' && options?.reassignTo && remaining.some((x) => x.id === options.reassignTo) ? options.reassignTo : null;
          chats.reassignConversations(id, next);
        } catch (skippedError) { logIgnored('agentStore.ts deleteAgent')(skippedError); }
      },
      cleanupAgentDuplicates: () => {
        const state = get();
        const plan = findAgentCleanupPlan(state.agents, state.archivedAgents);
        const summary = plan.summary;
        if (!summary.changed) return summary;
        try {
          const chats = require('./storeRefs').chatStoreRef().getState() as { reassignConversations?: (from: string, to: string | null) => void };
          // Chats can point at an active agent or at an archived snapshot (archive mode), so move both.
          for (const [from, keeper] of Object.entries(summary.mergedInto)) {
            if (keeper && keeper !== from) chats.reassignConversations?.(from, keeper);
          }
        } catch (skippedError) { logIgnored('agentStore.ts cleanupAgentDuplicates')(skippedError); }
        const activeAgentId = state.activeAgentId && summary.mergedInto[state.activeAgentId]
          ? summary.mergedInto[state.activeAgentId] : state.activeAgentId;
        set({ agents: plan.agents, archivedAgents: plan.archivedAgents, activeAgentId });
        return summary;
      },
      restoreAgent: (id) => {
        const archived = get().archivedAgents[id];
        if (!archived) return undefined;
        const archivedAgents = { ...get().archivedAgents };
        delete archivedAgents[id];
        const restored = { ...archived, updatedAt: now() };
        set((s) => ({ agents: s.agents.some((a) => a.id === id) ? s.agents : [...s.agents, restored], archivedAgents }));
        return restored;
      },
      setActiveAgent: (activeAgentId) => {
        // A built-in agent that was deleted (e.g. Atlas, used by off-grid mode) comes back when asked for.
        if (activeAgentId && !get().agents.some((a) => a.id === activeAgentId)) {
          const def = DEFAULT_AGENTS.find((d) => d.id === activeAgentId);
          if (def) set((s) => ({ agents: [...s.agents, { ...def, createdAt: now(), updatedAt: now() }] }));
          else if (get().archivedAgents[activeAgentId]) get().restoreAgent(activeAgentId);
          else return;
        }
        set({ activeAgentId });
        const agent = get().agents.find((a) => a.id === activeAgentId);
        // Apply the agent's preferred model (local or remote) and record a plain fallback notice when it is missing (audit AG08).
        if (agent) {
          try { void require('../agents/agentModel').applyAgentModel(agent).catch(() => undefined); } catch (skippedError) { logIgnored('agentStore.ts setActiveAgent model')(skippedError); }
        }
        if (agent?.contextLength) applyContextLength(agent.contextLength);
      },
      getAgent: (id) => (id ? get().agents.find((x) => x.id === id) : undefined),
      getArchivedAgent: (id) => (id ? get().archivedAgents[id] : undefined),
    }),
    {
      name: 'atlas-agent-storage',
      storage: createJSONStorage(() => AsyncStorage),
      // New built-in agents appear in existing installs once; deleting one keeps it deleted.
      merge: (persisted: unknown, current: AgentState): AgentState => {
        const p = (persisted || {}) as Partial<AgentState>;
        const agents: Agent[] = Array.isArray(p.agents) ? p.agents : current.agents;
        const seen: string[] = Array.isArray(p.seenDefaults) ? p.seenDefaults : agents.map((a) => a.id);
        // Shipped agents that were dropped (Teacher, the plain Assistant, Meeting Secretary) go away unless the person changed them.
        const DROPPED: Record<string, number> = { teacher: 0, assistant: 0, 'meeting-secretary': 0 };
        for (const id of Object.keys(DROPPED)) {
          const old = agents.find((a) => a.id === id);
          if (old && !old.lessons && !old.memories?.length && Math.abs(Date.parse(old.updatedAt) - Date.parse(old.createdAt)) < 1000) agents.splice(agents.indexOf(old), 1);
        }
        // The old Talk agent is removed from every phone that still has it, whatever it holds (it was dropped and only hidden before).
        const talk = agents.findIndex((a) => a.id === 'talk');
        if (talk >= 0) agents.splice(talk, 1);
        const droppedActive = p.activeAgentId && Object.keys(DROPPED).includes(p.activeAgentId) ? p.activeAgentId : p.activeAgentId === 'talk' ? 'talk' : null;
        const added = DEFAULT_AGENTS.filter((d) => !seen.includes(d.id) && !agents.some((a) => a.id === d.id));
        const archivedAgents = (p.archivedAgents && typeof p.archivedAgents === 'object' ? p.archivedAgents : {}) as Record<string, Agent>;
        // Shelly and Cody are working Agents. Restore them if an older install lost them, unless the person archived them.
        for (const id of ['phone-assistant', 'security-reviewer']) {
          if (agents.some((a) => a.id === id) || added.some((a) => a.id === id) || archivedAgents[id]) continue;
          const def = DEFAULT_AGENTS.find((d) => d.id === id);
          if (def) agents.push({ ...def, hidden: false, createdAt: now(), updatedAt: now() });
        }
        // Built-in prompt updates (only if the user never edited that agent's prompt).
        const fid = DEFAULT_AGENTS.find((d) => d.id === 'field-id')!;
        for (const a of agents) {
          // Migrate legacy per-agent tool ids (for example read_file/write_file) to manage_document (audit AG11).
          if (Array.isArray(a.enabledTools)) a.enabledTools = migrateAgentToolIds(a.enabledTools);
          if (a.id === 'phone-assistant' || a.id === 'security-reviewer') a.hidden = false;
          if (a.id === 'phone-assistant' && (a.name === 'Phone Assistant' || a.name === 'Assistant')) a.name = 'Shelly';
          if (a.id === 'phone-assistant' && a.systemPrompt === OLD_SHELLY_PROMPT) a.systemPrompt = DEFAULT_AGENTS.find((d) => d.id === 'phone-assistant')!.systemPrompt;
          // The code and security reviewer specialist is now named Cody; an untouched older one gets the new name and description.
          if (a.id === 'security-reviewer' && a.name === 'Security Reviewer'
              && a.description === 'Reads code or a setup and lists real security problems, worst first, each with a fix') {
            a.name = 'Cody';
            a.description = 'Code and security reviewer: reads code or a setup and lists real security problems, worst first, each with a fix';
          }
          if (a.id === 'home-chef' && a.systemPrompt === OLD_HOME_CHEF_PROMPT) a.systemPrompt = DEFAULT_AGENTS.find((d) => d.id === 'home-chef')!.systemPrompt;
          if (['accountant', 'home-chef', 'paperwork-reader', 'writer', 'repair-helper', 'game-master'].includes(a.id) && a.hidden === undefined) a.hidden = true;
          // Writer and Repair Helper are specialists with built-in knowledge now; an untouched older prompt gets it.
          if (a.id === 'writer' && a.enabledTools === undefined) a.enabledTools = [...WRITER_TOOLS];
          if (a.id === 'writer' && (a.systemPrompt === OLD_WRITER_PROMPT || a.systemPrompt === WRITER_PROMPT_PREFIX)) a.systemPrompt = DEFAULT_AGENTS.find((d) => d.id === 'writer')!.systemPrompt;
          // Add the book document rules to the earlier shipped Writer prompt without touching a custom prompt.
          if (a.id === 'writer' && a.systemPrompt.includes('BUILT-IN WRITING BASICS') && !a.systemPrompt.includes('BOOK BOOKKEEPING')) {
            a.systemPrompt = `${a.systemPrompt.trimEnd()}\n\n${WRITER_BOOKKEEPING}`;
          }
          // The Coder learned the shell, code search and the longer loop; an untouched older prompt gets the new one.
          if (a.id === CODER_AGENT.id && (a.systemPrompt === OLD_CODER_PROMPT || a.systemPrompt === PREV_CODER_PROMPT || a.systemPrompt === LAST_CODER_PROMPT)) { a.systemPrompt = CODER_AGENT.systemPrompt; a.description = CODER_AGENT.description; }
          // The Accountant learned the connected books and tax programs; a prompt that keeps the shipped rules gets them once.
          if (a.id === 'accountant' && a.systemPrompt.startsWith("You are the user's business accountant") && !a.systemPrompt.includes('CONNECTED BOOKS')) a.systemPrompt = `${a.systemPrompt.trimEnd()}\n\n${CONNECTED_BOOKS}`;
          if (a.id === 'repair-helper' && a.systemPrompt === OLD_REPAIR_PROMPT) a.systemPrompt = DEFAULT_AGENTS.find((d) => d.id === 'repair-helper')!.systemPrompt;
          // Agents that already use the calculator also get the other exact study tools (they are only sent when a message needs them).
          if (Array.isArray(a.enabledTools) && a.enabledTools.includes('calculator')) for (const t of ['analysis', 'study_math', 'science_data', 'study_helpers']) if (!a.enabledTools.includes(t)) a.enabledTools = [...a.enabledTools, t];
          // Older Field ID prompts allowed an EDIBLE verdict from a photo; replace them.
          if (a.id === 'field-id' && (a.systemPrompt.includes('NEVER say a wild plant') ||
              a.systemPrompt.includes('EDIBLE, POISONOUS, or NOT SURE'))) a.systemPrompt = fid.systemPrompt;
          // Add built-in identification basics to Field ID prompts that don't have them yet.
          if (a.id === 'field-id' && !a.systemPrompt.includes('BUILT-IN IDENTIFICATION BASICS')) a.systemPrompt = fid.systemPrompt;
          // Extend only Atlas's original shipped prompt. Never overwrite a custom agent.
          if (a.id === 'atlas' && promptHash(a.systemPrompt) === 1238314950 &&
              !a.systemPrompt.includes('You also handle photo identification')) {
            a.systemPrompt = DEFAULT_AGENTS.find((d) => d.id === 'atlas')!.systemPrompt;
          }
          // Add built-in emergency basics to Atlas prompts that don't have them yet.
          const atlasDefault = DEFAULT_AGENTS.find((d) => d.id === 'atlas')!;
          if (a.id === 'atlas' && !a.systemPrompt.includes('BUILT-IN BASICS') && a.systemPrompt.startsWith('You are ATLAS')) a.systemPrompt = atlasDefault.systemPrompt;
          // The shipped Jake prompt once had a personal name written in; use the "Your name" setting instead.
          if (a.id === 'jock-boyfriend' && promptHash(a.systemPrompt) === OLD_PERSONAL_JAKE_HASH) {
            a.systemPrompt = DEFAULT_AGENTS.find(d => d.id === 'jock-boyfriend')!.systemPrompt;
          }
          if (a.id === 'counselor' && a.systemPrompt.startsWith('You are a warm, skilled counselor having a private conversation')) { a.systemPrompt = COUNSELOR_PROMPT; if (!a.contextLength) a.contextLength = 8192; }
          if (a.id === 'counselor' && Array.isArray(a.enabledTools) && !a.enabledTools.includes('update_project_document')) { a.enabledTools = [...a.enabledTools, 'update_project_document']; }
          // Upgrade only the shipped placeholder persona, never a user-customized Jake prompt.
          if (a.id === 'jock-boyfriend' && a.systemPrompt.startsWith('Roleplay a warm, confident, sporty, playful boyfriend character')) {
            const jake = DEFAULT_AGENTS.find(d => d.id === 'jock-boyfriend')!;
            a.systemPrompt = jake.systemPrompt;
            a.name = jake.name;
            a.description = jake.description;
          }
        }
        // Duplicate cleanup waits for the person's button or cleanupAgentDuplicates, because chats can point at
        // archived snapshots and must move with them. Hydration keeps every saved copy so no chat loses its agent.
        return {
          ...current, ...p,
          // Old installs defaulted to Atlas without any user action. New installs use No agent.
          activeAgentId: droppedActive ? (droppedActive === 'assistant' ? 'phone-assistant' : null) : !p.noAgentDefaultMigrated && p.activeAgentId === 'atlas' ? null : (p.activeAgentId ?? null),
          noAgentDefaultMigrated: true,
          agents: [...agents, ...added], seenDefaults: DEFAULT_AGENTS.map((d) => d.id),
          archivedAgents,
        };
      },
    },
  ),
);

/** An agent's system prompt with its learned lessons underneath. */
const OLD_HOME_CHEF_PROMPT = "You are a friendly home cook running privately on the user's phone. You plan simple dinners from the ingredients the user has, scale amounts for their group, work to the time they have, and never include a food they said they cannot or will not eat. Say what extra they would need to buy.";
const WRITER_PROMPT_PREFIX = `You are a skilled writing partner running for the user with their chosen privacy setting. Help draft, edit and improve writing: messages, emails, stories, journals, essays, posts.
- Match the user's voice and the tone they ask for.
- When editing, keep their meaning; show the improved version first, then (briefly) what changed if useful.
- Ask one short question only when you truly need missing details.
- Be direct and practical. No lectures.`;
const OLD_WRITER_PROMPT = `You are a skilled writing partner running privately on the user's own phone. Help draft, edit and improve writing: messages, emails, stories, journals, essays, posts.
- Match the user's voice and the tone they ask for.
- When editing, keep their meaning; show the improved version first, then (briefly) what changed if useful.
- Ask one short question only when you truly need missing details.
- Be direct and practical. No lectures.`;
const OLD_REPAIR_PROMPT = "You are a practical, safety-first repair helper running privately on the user's phone. You ask a few short questions, give likely causes with a way to check each, then safe steps in order. You never suggest bypassing a safety device and you tell the user plainly when a job needs a professional. If you do not know an error code or part number, say so.";
/** Hash of the earlier shipped Jake prompt (it had a personal name written in). */
const OLD_PERSONAL_JAKE_HASH = 821464900;
function promptHash(text: string): number {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h;
}

/** Fills {{name}} in agent prompts from Settings > Your name. */
export function fillUserName(prompt: string): string {
  if (!prompt.includes('{{name}}')) return prompt;
  let name = '';
  try { name = String(require('./appStore').useAppStore.getState().settings?.userName || '').trim(); } catch (skippedError) { /* no settings yet */ logIgnored('agentStore.ts line 424')(skippedError); }
  return prompt.replace(/\{\{name\}\}/g, name || 'the user');
}

export function agentPromptWithLessons(agent: Agent, selectedMemories?: string[], context?: string): string {
  // Shipped prompts once promised all work stayed on the phone; never repeat that claim when it may be false (audit AG12).
  const base = neutralizePhoneClaims(fillUserName(agent.systemPrompt.trim()));
  // Gate lessons by the turn text. Without turn text, use the agent's own name and prompt: a Taxes agent keeps its
  // tax lessons, while a general agent does not get an unrelated fact. Default to the whole base prompt for that.
  const haystack = context ?? `${agent.name}\n${agent.systemPrompt}`;
  const lessons = relevantLessons(agent.lessons?.trim() ?? '', haystack, AGENT_LESSONS_CHARS);
  let p = lessons ? `${base}\n\nLessons learned from practice (follow these):\n${lessons}` : base;
  let memories: string[];
  if (selectedMemories !== undefined) memories = selectedMemories;
  else {
    let chat: any; let project: any;
    try {
      const refs = require('./storeRefs');
      const cs = refs.chatStoreRef().getState();
      chat = cs.conversations.find((c: { id: string }) => c.id === cs.activeConversationId);
      project = chat?.projectId ? refs.projectStoreRef().getState().getProject(chat.projectId) : undefined;
    } catch { /* stores not ready */ }
    memories = require('../services/memoryPrompt').defaultAgentMemories(agent, { chat, project, conversationId: chat?.id });
  }
  if (memories.length) p += `\n\nWhat you know about the user (they asked you to remember):\n${memories.map((m: string) => '- '.concat(String(m))).join('\n')}`;
  return p;
}

/** The open chat: its own agent (if it picked one), the answer cap of its project and its chat setting overrides. Read through storeRefs, which has no imports of its own. */
function openChatSettings(): { agentId?: string; agent?: Agent; cap?: number; overrides?: ProjectChatOverrides } {
  try {
    const refs = require('./storeRefs');
    const chat = refs.chatStoreRef().getState();
    const open = chat.conversations.find((c: { id: string }) => c.id === chat.activeConversationId);
    const project = open?.projectId ? refs.projectStoreRef().getState().getProject(open.projectId) : undefined;
    // Same resolver as the prompt and tools (audit AG01/AG15): chat agent, then archived snapshot, then global agent.
    const { resolveEffectiveContext } = require('../agents/effectiveAgent') as typeof import('../agents/effectiveAgent');
    const state = useAgentStore.getState();
    const ctx = resolveEffectiveContext({ chat: open ?? null, project: project ?? null, agents: state.agents, activeAgentId: state.activeAgentId, archivedAgents: state.archivedAgents });
    return { agentId: ctx.agentId ?? undefined, agent: ctx.agent ?? undefined, cap: answerCapFor(project), overrides: normalizeProjectChatOverrides(project?.chatOverrides) };
  } catch { return {}; }
}

/** Sampling overrides of the active agent (only the ones it sets). */
export function activeAgentOverrides(): { temperature?: number; topP?: number; maxTokens?: number; repeatPenalty?: number } {
  if (inBackgroundWork()) return {}; // a background job is not a chat reply: no persona, no short-answer limits
  // The effective agent: the chat's own agent wins, then its archived snapshot, then the globally active agent.
  const chatSettings = openChatSettings();
  const state = useAgentStore.getState();
  const a = chatSettings.agent ?? state.agents.find((x) => x.id === state.activeAgentId);
  const o: any = {};
  // Low-battery mode caps answer length for every agent.
  if (lowPowerActive()) {
    const cap = useLowPower.getState().maxTokens;
    const base = (a && typeof a.maxTokens === 'number') ? a.maxTokens : cap;
    o.maxTokens = Math.min(base, cap);
  }
  // A project reply length override replaces the normal reply limit (and an agent limit), but keeps the low-battery cap.
  const projectReplyTokens = replyLengthTokens(chatSettings.overrides?.replyLength);
  if (projectReplyTokens !== undefined) {
    o.maxTokens = o.maxTokens !== undefined ? Math.min(projectReplyTokens, o.maxTokens) : projectReplyTokens;
  } else {
    // A project set to short answers caps the chats inside it.
    const projectCap = chatSettings.cap;
    if (projectCap !== undefined) o.maxTokens = Math.min(o.maxTokens ?? a?.maxTokens ?? projectCap, projectCap);
  }
  const projectTemperature = chatSettings.overrides?.temperature;
  if (!a) {
    if (typeof projectTemperature === 'number') o.temperature = projectTemperature;
    if (require('./uiModeStore').useUiModeStore.getState().interfaceMode === 'audio') o.maxTokens = Math.min(o.maxTokens ?? 96, 96);
    return o;
  }
  if (typeof a.temperature === 'number') o.temperature = a.temperature;
  if (typeof a.topP === 'number') o.topP = a.topP;
  if (typeof a.maxTokens === 'number' && o.maxTokens === undefined) o.maxTokens = a.maxTokens;
  if (typeof a.repeatPenalty === 'number') o.repeatPenalty = a.repeatPenalty;
  if (typeof projectTemperature === 'number') o.temperature = projectTemperature;
  if (require('./uiModeStore').useUiModeStore.getState().interfaceMode === 'audio') {
    o.maxTokens = Math.min(o.maxTokens ?? 96, 96);
  }
  return o;
}

/** Tools for the effective agent, or null to use the app-wide toggles. @public */
export function activeAgentTools(): string[] | null {
  try {
    const refs = require('./storeRefs');
    const chatState = refs.chatStoreRef().getState();
    const open = chatState.conversations.find((c: { id: string }) => c.id === chatState.activeConversationId);
    const project = open?.projectId ? refs.projectStoreRef().getState().getProject(open.projectId) : undefined;
    const state = useAgentStore.getState();
    let safeMode = false; let appDefaults: string[] = [];
    try {
      const settings = require('./appStore').useAppStore.getState().settings;
      safeMode = !!settings?.safeMode;
      appDefaults = settings?.enabledTools ?? [];
    } catch { /* app store not ready */ }
    const { resolveEffectiveContext } = require('../agents/effectiveAgent') as typeof import('../agents/effectiveAgent');
    const ctx = resolveEffectiveContext({
      chat: open ?? null, project: project ?? null, agents: state.agents,
      activeAgentId: state.activeAgentId, archivedAgents: state.archivedAgents, safeMode, appDefaults,
    });
    return ctx.agentTools ? [...ctx.agentTools] : null;
  } catch {
    const { activeAgentId, agents } = useAgentStore.getState();
    const a = agents.find((x) => x.id === activeAgentId);
    return a?.enabledTools ?? null;
  }
}

function applyContextLength(ctx: number): void {
  // Lazy requires keep this store light and avoid appStore/service import cycles.
  try {
    const { useAppStore } = require('./appStore');
    const st = useAppStore.getState();
    const activeModel = st.downloadedModels?.find((m: any) => m.id === st.activeModelId);
    const isLiteRT = activeModel?.engine === 'litert';
    let safeCtx = Math.max(1024, ctx);

    if (isLiteRT) {
      // LiteRT owns a separate token budget. Let capable models use larger contexts;
      // ctxGuard will roll back automatically if this specific device/model cannot load it.
      if (st.modelMaxContext && st.modelMaxContext > 0) {
        safeCtx = Math.min(safeCtx, st.modelMaxContext);
      }
    } else {
      try {
        const { hardwareService } = require('../services/hardware');
        const { getMaxContextForDevice } = require('../utils/contextLimits');
        const ramGB = hardwareService.getTotalMemoryGB();
        const deviceCap = ramGB === 4 ? 8192 : getMaxContextForDevice(ramGB * 1024 ** 3);
        safeCtx = Math.min(safeCtx, deviceCap);
      } catch (skippedError) { /* use the requested value if hardware probing is unavailable */ logIgnored('agentStore.ts line 507')(skippedError); }
      if (st.modelMaxContext && st.modelMaxContext > 0) {
        safeCtx = Math.min(safeCtx, st.modelMaxContext);
      }
    }

    const settingKey = isLiteRT ? 'liteRTMaxTokens' : 'contextLength';
    if (st.settings?.[settingKey] !== safeCtx) st.updateSettings({ [settingKey]: safeCtx });
  } catch (skippedError) { /* ignore */ logIgnored('agentStore.ts line 515')(skippedError); }
}



/*
 * Store-owned runtime hooks. The services and agent model helper read these registries, so they do not
 * import the stores and create dependency cycles.
 */
try { require('./storeRefs').registerAgentStore(useAgentStore); } catch { /* store refs not ready */ }
registerActiveAgentOverrides(activeAgentOverrides);
registerAgentModelRuntime({
  world: () => {
    let localModels: Array<{ id: string; name?: string }> = [];
    let currentLocalModelId: string | null = null;
    try {
      const app = require('./appStore').useAppStore.getState();
      localModels = app.downloadedModels.map((m: { id: string; name?: string }) => ({ id: m.id, name: m.name }));
      currentLocalModelId = app.activeModelId;
    } catch { /* app store not ready */ }
    let activeRemoteModelId: string | null = null;
    let servers: Array<{ id: string; name?: string }> = [];
    let discoveredModels: Record<string, Array<{ id: string; name?: string }>> = {};
    try {
      const remote = require('./remoteServerStore').useRemoteServerStore.getState();
      activeRemoteModelId = remote.activeRemoteTextModelId;
      servers = remote.servers.map((server: { id: string; name?: string }) => ({ id: server.id, name: server.name }));
      discoveredModels = remote.discoveredModels as Record<string, Array<{ id: string; name?: string }>>;
    } catch { /* remote store not ready */ }
    return { localModels, currentLocalModelId, activeRemoteModelId, servers, discoveredModels };
  },
  findAgent: (id) => {
    const live = useAgentStore.getState();
    return live.agents.find((a) => a.id === id) ?? live.archivedAgents?.[id];
  },
  setLocal: (modelId) => {
    try { require('./remoteServerStore').useRemoteServerStore.getState().setActiveRemoteTextModelId(null); } catch { /* remote store not ready */ }
    require('./appStore').useAppStore.getState().setActiveModelId(modelId);
    try {
      const hooks = require('../bootstrap/hookRegistry');
      hooks.callHook(hooks.HOOKS.agentModelChosen, modelId);
    } catch { /* hook registry not loaded */ }
  },
  setRemote: async (serverId, modelId) => {
    const manager = require('../services/remoteServerManager') as typeof import('../services/remoteServerManager');
    await manager.remoteServerManager.setActiveRemoteTextModel(serverId, modelId);
  },
});
