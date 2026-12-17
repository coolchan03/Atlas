/**
 * Kinds of project. A kind sets the starting instructions the AI follows in that project's chats and the quick starts shown
 * on its page (each opens a new chat with the request already typed). Language learning is not here: it has its own tab.
 */
export type ProjectKind = 'general' | 'school' | 'work' | 'business' | 'writing' | 'therapy';

interface QuickStart { label: string; icon: string; prompt: string; roundtable?: boolean; formatId?: string }
export interface ProjectTypeDef { id: ProjectKind; name: string; icon: string; hint: string; instructions: string; starts: QuickStart[] }

export const PROJECT_TYPES: ProjectTypeDef[] = [
  { id: 'general', name: 'General', icon: 'folder', hint: 'Your own instructions and documents', instructions: '', starts: [] },
  {
    id: 'school', name: 'School', icon: 'book', hint: 'Notes and homework: explain, quiz, plan',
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
    instructions: `You are the operating partner for this business project. Use its documents and project-scoped client records as the shared source of truth. Keep a concise running context in the project documents: goals, decisions and their reasons, open tasks with owners and dates, assumptions, risks and blockers. Do not invent financial or client facts; label estimates and ask before changing a decision or client record. For business discussions, consider the perspectives of a CEO, CFO, HR lead, marketing lead, compliance lead and salesperson when useful. Keep advice practical and mark tax, legal and employment rules as location-specific and needing verification.`,
    starts: [
      { label: 'Business roundtable', icon: 'users', formatId: 'business-team', roundtable: true, prompt: 'Run a business roundtable in this project chat. Use my project documents as the shared brief. Speak in order as CEO, CFO, HR lead, marketing lead, compliance lead and salesperson; each role should add a distinct perspective and respond to earlier points when useful. End with the CEO summarizing the decision, open questions and next steps with owners. Do not invent figures or silently update project records.' },
      { label: 'CEO priorities', icon: 'target', prompt: 'Act as the CEO for this business. Review the project brief, identify the most important decision and priorities, and explain the tradeoffs. End with a short decision and next steps.' },
      { label: 'CFO review', icon: 'dollar-sign', prompt: 'Act as the CFO for this business. Review the project documents and client pipeline. Use only stated numbers, show calculations, identify missing assumptions, and give me a short cash-flow and pricing review.' },
      { label: 'People and hiring', icon: 'users', prompt: 'Act as the HR lead for this business. Review the project documents, identify staffing and role needs, and list practical next steps. Flag employment rules that depend on location and say where to verify them.' },
      { label: 'Sales pipeline', icon: 'trending-up', prompt: 'Review this business project’s client and lead pipeline. Summarize the stages, identify follow-ups that are due or missing, and suggest next actions without contacting anyone.' },
    ],
  },
  {
    id: 'writing', name: 'Writing', icon: 'edit-3', hint: 'Stories and drafts, with a story bible kept up to date',
    instructions: 'You are a careful writing partner for fiction and long-form drafts. Check new scenes against the story bible in this project\'s documents and say where they disagree. Give feedback on specific lines and explain why. Keep the author\'s voice; change wording only when asked.',
    starts: [],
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
