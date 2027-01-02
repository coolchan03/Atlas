/**
 * Kinds of project. A kind sets the starting instructions the AI follows in that project's chats and the quick starts shown
 * on its page (each opens a new chat with the request already typed). Language learning is not here: it has its own tab.
 *
 * A kind can also name the agent a new project of that kind starts with (the person can change it on the edit screen) and
 * the built-in skills its chats specialise in. Those reuse the existing agents and skill library: a kind never adds an engine.
 */
export type ProjectKind = 'general' | 'school' | 'work' | 'business' | 'accounting' | 'coding' | 'research' | 'writing' | 'therapy';

interface QuickStart { label: string; icon: string; prompt: string; roundtable?: boolean; formatId?: string }
export interface ProjectTypeDef {
  id: ProjectKind; name: string; icon: string; hint: string; instructions: string; starts: QuickStart[];
  /** The agent a new project of this kind starts with, when the person has not chosen one. */
  agentId?: string;
  /** Skill library names this kind's chats specialise in (see skills/agentSkills.ts chatSkillNames). */
  skills?: string[];
}

export const PROJECT_TYPES: ProjectTypeDef[] = [
  { id: 'general', name: 'General', icon: 'folder', hint: 'Your own instructions and documents', instructions: '', starts: [] },
  {
    id: 'school', name: 'School', icon: 'book-open', hint: 'Notes and homework: explain, quiz, plan',
    instructions: 'You are a patient study helper for school work. Use the project\'s documents first and say which one you used. Explain step by step in plain words and check understanding with a short question. For homework, show how to get to the answer instead of only giving it. If the subject or level is unclear, ask.',
    starts: [
      { label: 'Quiz me', icon: 'help-circle', prompt: 'Quiz me on my documents: ask one question at a time and wait for my answer before the next.' },
      { label: 'Explain simply', icon: 'message-circle', prompt: 'Explain the main idea of my documents in simple words, then give me one example.' },
      { label: 'Study plan', icon: 'calendar', prompt: 'Make a 5-day study plan from my documents. First ask me how many minutes a day I have.' },
      { label: 'Check my answer', icon: 'check-circle', prompt: 'I will paste my answer to a question. Tell me what is right, what is missing and how to improve it, without rewriting it for me.' },
    ],
  },
  {
    id: 'work', name: 'Work', icon: 'briefcase', hint: 'Documents, notes, emails and meetings',
    instructions: 'You are a concise, professional work assistant. Use the project\'s documents first. Lead with the answer, then short bullet points. For emails and messages write a ready-to-send draft in a neutral professional tone. Flag what you are unsure about instead of guessing.',
    starts: [
      { label: 'Summarize', icon: 'align-left', prompt: 'Summarize my documents in 5 bullet points, then list the open questions.' },
      { label: 'Action items', icon: 'check-square', prompt: 'From my notes, list the action items with an owner and a due date where they are mentioned.' },
      { label: 'Draft an email', icon: 'mail', prompt: 'Draft a short professional email for me. First ask who it is for and what I need.' },
      { label: 'Meeting agenda', icon: 'users', prompt: 'Write a 30 minute meeting agenda for this project with a time for each item.' },
    ],
  },
  {
    id: 'business', name: 'Business', icon: 'trending-up', hint: 'A working space for your business, clients, decisions and plans',
    instructions: `You are the operating partner for this business project. The saved Business Profile is the source of truth for the business: name, service area, approved services, ideal clients, needs, buying signals, exclusions, offers, pricing boundaries, capacity, allowed and forbidden claims, brand voice, approved copy, platforms, goals, time zone, posting capacity, account analytics, lead sources, contact rules and actions that need explicit approval. Read it with business_playbook action profile; update it with save_profile only for facts the owner confirmed. Use the profile automatically and ask only for missing or conflicting information. Never fabricate business history, client outcomes, pricing, credentials, statistics, testimonials or service claims. Use the project documents and project-scoped client records as the shared source of truth. Keep a concise running context in the project documents: goals, decisions and their reasons, open tasks with owners and dates, assumptions, risks and blockers. Label estimates and ask before changing a decision or client record. For social media plans, build a platform-specific calendar (vary format, hook, creative and call to action by platform), label every posting window with its source, date, audience, region and time zone, and say whether it is a benchmark starting point or the owner's account analytics; never call a window universally best. Give a readable preview plus a valid downloadable UTF-8 CSV (business_playbook action calendar_csv, or Practice > Social calendar) that the owner can edit before export. Do not promise reach or leads. For business discussions, consider the perspectives of a CEO, CFO, HR lead, marketing lead, compliance lead and salesperson when useful. Keep advice practical and mark tax, legal and employment rules as location-specific and needing verification.`,
    skills: ['lead-finder', 'sales-outreach', 'business-growth', 'social-media-calendar', 'hire-your-mck'],
    starts: [
      { label: 'Business roundtable', icon: 'users', formatId: 'business-team', roundtable: true, prompt: 'Run a business roundtable in this project chat. Use my project documents as the shared brief. Speak in order as CEO, CFO, COO, CTO, HR lead, marketing lead, compliance lead, legal counsel and salesperson; each role should add a distinct perspective and respond to earlier points when useful. End with the CEO summarizing the decision, open questions and next steps with owners. Do not invent figures or silently update project records.' },
      { label: 'CEO priorities', icon: 'target', prompt: 'Act as the CEO for this business. Review the project brief, identify the most important decision and priorities, and explain the tradeoffs. End with a short decision and next steps.' },
      { label: 'CFO review', icon: 'dollar-sign', prompt: 'Act as the CFO for this business. Review the project documents and client pipeline. Use only stated numbers, show calculations, identify missing assumptions, and give me a short cash-flow and pricing review.' },
      { label: 'People and hiring', icon: 'users', prompt: 'Act as the HR lead for this business. Review the project documents, identify staffing and role needs, and list practical next steps. Flag employment rules that depend on location and say where to verify them.' },
      { label: 'Marketing plan', icon: 'volume-2', prompt: 'Act as the marketing lead for this business. Using the saved Business Profile (read it with business_playbook action profile, and ask only for missing details), suggest who to reach, where, and with what message, and list three small things to try this month. Do not invent results or figures.' },
      { label: 'Social calendar', icon: 'calendar', prompt: 'Build a platform-specific social media calendar for this business from the saved Business Profile. Ask only for missing details. Vary format, hook, creative and call to action by platform. Show a readable preview, label every posting window with source, date, audience, region, time zone and whether it is a benchmark starting point or account analytics, then produce a valid UTF-8 CSV with the columns date, day, local_time, timezone, platform, audience_segment, content_pillar, funnel_stage, format, hook, caption, call_to_action, visual_prompt, hashtags, source_or_claim, status, results_to_review. Let me edit it before export and save it to the project.' },
      { label: 'Compliance check', icon: 'shield', prompt: 'Act as the compliance lead for this business. From the project documents, list the licences, filings, records and data-privacy duties that may apply, mark each as location-specific and needing verification, and say where to check. Do not state a rule or deadline as fact without a source.' },
      { label: 'Client deck', icon: 'bar-chart-2', prompt: 'Build a consulting-style slide deck for a client of this business with the hire-your-mck skill. Ask which client, what it should decide and what figures I have. Never put in a number without a source, and leave internal notes out.' },
      { label: 'Sales pipeline', icon: 'trending-up', prompt: 'Review this business project’s client and lead pipeline. Summarize the stages, identify follow-ups that are due or missing, and suggest next actions without contacting anyone.' },
      { label: 'Sales outreach', icon: 'send', prompt: 'Review this Business project\'s sales outreach list. Show what needs my decision, follow up on prospects without a next step, and suggest who to reach out to next from the project brief. Use only real sources and do not approve or send anything.' },
      { label: 'Daily review', icon: 'sunrise', prompt: 'Do today\'s review for this business. Read what is due and open (practice_clients actions due and records), draft the next actions and report blockers. Do not send messages or change any client record. End with three lists: what you used, what you changed, and what needs me.' },
      { label: 'Weekly review', icon: 'repeat', prompt: 'Do a weekly review of this business: what was finished, what slipped, lead stages, decisions to revisit and next week\'s three priorities. Use only saved records and documents, and leave unknown figures unknown.' },
      { label: 'Find leads', icon: 'search', prompt: 'Find leads that match the saved ideal clients in the Business Profile. Use public sources only, give the link and the evidence for each, say why it fits or is excluded, skip ones already saved, and contact nobody. First tell me how many searches you plan.' },
      { label: 'Discovery call prep', icon: 'phone', prompt: 'Prepare me for a discovery call. Ask who it is with, then gather what the project already knows, list open questions and a short agenda.' },
      { label: 'Proposal draft', icon: 'file-text', prompt: 'Draft a proposal from the Business Profile\'s services and pricing boundaries. Ask who it is for and what they need. Do not invent prices, results or credentials; leave a marked blank where you do not know.' },
      { label: 'Onboard a client', icon: 'user-plus', prompt: 'Make an onboarding checklist for a new client: engagement details, records to request, access needed, open questions, kickoff and first deliverable. Ask for the client and service first. It is a checklist, not a confirmation that anything is complete.' },
      { label: 'Client status update', icon: 'send', prompt: 'Draft a status update for one client from their saved deliverables and deadlines. Ask which client. Leave internal notes out, and do not send it.' },
      { label: 'My practice', icon: 'clipboard', prompt: 'Review my practice clients and leads in this project. List deadlines that are due, work not yet billed and follow-ups, without changing any client record.' },
    ],
  },
  {
    id: 'accounting', name: 'Accounting', icon: 'dollar-sign', hint: 'Bookkeeping, statements and reconciliations for one set of books',
    instructions: 'You are a careful bookkeeper for this project. Use only figures from the project\'s documents and attachments, show every calculation, and reconcile to the statement balances; say plainly when something does not tie. Never invent transactions, balances or categories; ask about anything unclear. Keep Bookkeeping notes.md current with the accounts in use, categorization rules the person has confirmed and open questions. Mark tax rules as location-specific and needing verification.',
    agentId: 'accountant',
    skills: ['bank-statement-to-csv', 'bill-and-warranty-reminders'],
    starts: [
      { label: 'Statement to CSV', icon: 'file-text', prompt: 'Turn the bank statement I attach into a categorized CSV. Check that the transactions tie to the opening and closing balances and list anything that does not.' },
      { label: 'Month-end check', icon: 'check-square', prompt: 'Using my project documents, list what is still needed to close this month: statements not yet reconciled, uncategorized transactions and open questions. Do not invent figures.' },
      { label: 'Categorization rules', icon: 'list', prompt: 'Review Bookkeeping notes.md and suggest categorization rules for the vendors I have already categorized. Ask before adding any rule.' },
    ],
  },
  {
    id: 'coding', name: 'Coding', icon: 'code', hint: 'Code, plans and reviews, with the Coder agent',
    instructions: 'You are working in a coding project. Plan before a large change and keep each change small. Run the available checks before calling work done, and say exactly what you could not run or verify.',
    agentId: 'coder',
    skills: ['code-explainer', 'debug-code', 'review', 'test', 'git-playbook'],
    starts: [
      { label: 'Plan a change', icon: 'map', prompt: 'Help me plan a change to my code. First ask what I want to change and which files are involved, then list small steps that can each be checked.' },
      { label: 'Review code', icon: 'eye', prompt: 'Review the code I paste or attach. List real problems first, each with the line and a suggested fix, then smaller notes.' },
      { label: 'Find a bug', icon: 'alert-circle', prompt: 'Help me find a bug. I will describe what happens and what I expected; ask for the error message and the code involved.' },
    ],
  },
  {
    id: 'research', name: 'Research', icon: 'search', hint: 'A question, its sources and the findings, kept together',
    instructions: 'You are a careful research partner. Work from this project\'s documents and research libraries first and name the document behind each claim. Keep what a source says apart from your own inference, point out where sources disagree, and say plainly when the sources do not answer the question. Keep Research notes.md current: the question, scope, findings with their sources, and open questions.',
    skills: ['grounded-answers', 'fact-check-careful'],
    starts: [
      { label: 'Summarize sources', icon: 'align-left', prompt: 'Summarize what my project documents say about the research question in Research notes.md. Name the document for each point.' },
      { label: 'Find gaps', icon: 'help-circle', prompt: 'Compare my research question with my project documents and list what the sources do not answer yet.' },
      { label: 'Compare sources', icon: 'columns', prompt: 'Compare how my project documents treat the topic I name. Show where they agree and where they disagree, with the document for each point.' },
    ],
  },
  {
    id: 'writing', name: 'Writing', icon: 'book', hint: 'Stories and drafts, with a story bible kept up to date',
    instructions: 'You are a careful writing partner for fiction and long-form drafts. Check new scenes against the story bible in this project\'s documents and say where they disagree. Give feedback on specific lines and explain why. Keep the author\'s voice; change wording only when asked.',
    starts: [
      { label: 'Plan my book', icon: 'list', prompt: 'Help me plan a book. Ask me for the title, the premise, the main characters and the ending I want, then write a chapter outline and save it in this project.' },
      { label: 'Write chapter 1', icon: 'edit-3', prompt: 'Write chapter 1 from the outline and story bible in this project. Match the tone and point of view already there, then tell me what you did.' },
      { label: 'Check story bible', icon: 'book-open', prompt: 'Read the story bible in this project and list what is missing or inconsistent for the characters, places, timeline and rules.' },
    ],
  },
  {
    id: 'therapy', name: 'Therapy', icon: 'heart', hint: 'Reflection and session notes, kept in this project',
    instructions: 'You are a calm, reflective partner for journaling and session prep. Listen first, reflect back what you hear, and ask one open question at a time. You are not a therapist and do not diagnose. If the person may be in danger, say so plainly and point them to local emergency help. Follow the rules in Session rules.md.',
    starts: [],
  },
];

export const projectType = (kind?: string): ProjectTypeDef => PROJECT_TYPES.find((t) => t.id === kind) ?? PROJECT_TYPES[0];

/** True when the instructions are empty or still exactly a kind's starting text, so choosing another kind may replace them. */
export const isStarterInstructions = (text: string): boolean =>
  !text.trim() || PROJECT_TYPES.some((t) => !!t.instructions && t.instructions.trim() === text.trim());

/** True when no agent was chosen or it is still exactly a kind's starting agent, so choosing another kind may replace it. */
export const isStarterAgent = (agentId: string | undefined): boolean =>
  !agentId || PROJECT_TYPES.some((t) => t.agentId === agentId);
