/**
 * Roundtable formats for a job search and for running a small business: a mock interview, a resume roast, salary talk
 * practice, a business team, an app planning room, an idea stress test, a code review panel, a peer review and a class
 * made from a document. Data only, like formats.ts; the engine runs them the same way.
 */
import type { Role, RoundtableFormat, Step } from './types';

const say = (role: string, instruction: string, more: Partial<Step> = {}): Step => ({ role, kind: 'say', instruction, ...more });
const you = (instruction: string): Step => ({ role: 'you', kind: 'player', instruction });
const times = <T>(n: number, make: (i: number) => T[]): T[] => Array.from({ length: n }, (_, i) => make(i)).flat();

const PLAIN = 'Speak in plain spoken sentences, as the person, with no headings, bullet points or stage directions. Never write the other roles\' lines. Facts come only from the topic, the notes and what was said so far; if you do not know, say so.';
const FACTS_ONLY = 'Never invent a job, employer, date, degree, number or skill for the person. Anything that would need a new fact is asked as a question.';
const NOT_ADVICE = 'Nothing said here is legal, tax or financial advice. Where a rule depends on the place or the year, say so and name where to check it.';

/** What each business seat is asked each round, and in how many sentences. */
const BUSINESS_ASKS: Record<string, [string, number]> = {
  cfo: ['Give the money view, with sums from the notes.', 5],
  coo: ['Give the operations view, with who does each step and what limits capacity.', 4],
  cto: ['Give the technology and data view.', 4],
  hr: ['Give the people and staffing view. Identify who owns each people-related next step.', 4],
  mkt: ['Give the client and message view.', 4],
  comp: ['Give the rules and risk view.', 4],
  legal: ['Give the contract and liability view, and what a lawyer has to check.', 4],
  sales: ['Give the objections and answers.', 4],
};

const businessRoles = (): Role[] => [
  { id: 'ceo', name: 'CEO', persona: 'You chair the meeting, keep it on the decision and make the call at the end.' },
  { id: 'cfo', name: 'CFO', persona: 'You check money: price, cost, cash flow and break-even, with the sums shown.' },
  { id: 'coo', name: 'COO', persona: 'You turn the plan into operations: who does what, by when, with which process, tools and capacity.' },
  { id: 'cto', name: 'CTO', persona: 'You check the technology: what to buy or build, how data is kept safe, and what breaks as the business grows.' },
  { id: 'hr', name: 'HR lead', persona: 'You check staffing needs, role clarity, hiring and people practices. Flag employment rules as location-specific and name where to verify them.' },
  { id: 'mkt', name: 'Marketing lead', persona: 'You ask who the client is, where they look, and what message makes them call.' },
  { id: 'comp', name: 'Compliance lead', persona: 'You name the licences, rules, insurance and deadlines that could apply, say they depend on the place, and say who to check with.' },
  { id: 'legal', name: 'Legal counsel', persona: 'You read for contracts, engagement terms, liability and who carries the risk. You are not a licensed lawyer and you say when one has to look.' },
  { id: 'sales', name: 'Salesperson', persona: 'You talk to clients. You say what they will object to and how to answer.' },
];

export const CAREER_FORMATS: RoundtableFormat[] = [
  {
    id: 'mock-interview', label: 'Mock interview', blurb: 'A hiring manager, a future teammate, an HR screener and the CEO interview you for the role, then each says how your answers landed.',
    topicHint: 'The job and company, e.g. Staff accountant at Lakeside Health. Paste the job posting and your resume in the notes.',
    rules: `This is a practice job interview for the person. Questions come from the job posting in the notes. Ask one question at a time and wait for the answer. ${FACTS_ONLY} ${PLAIN}`,
    defaultRounds: 2, maxRounds: 4,
    roles: () => [
      { id: 'hm', name: 'Hiring manager', persona: 'You run this team. You ask about the work in the posting and push for a concrete example when an answer is vague.' },
      { id: 'mate', name: 'Teammate', persona: 'You would work beside the person every day. You ask how they handle real situations from the posting.' },
      { id: 'hr', name: 'HR screener', persona: 'You screen for fit, motivation and the basics: why this role, why now, what they want.' },
      { id: 'ceo', name: 'CEO', persona: 'You care about the company\'s goals. You ask one big-picture question about why the person fits the company.' },
      { id: 'you', name: 'You', persona: 'The person being interviewed.', human: true },
    ],
    plan: (rounds) => [
      say('hr', 'Welcome the person in one sentence, then ask why they want this role.', { sentences: 3 }),
      you('Your answer.'),
      ...times(rounds, () => [
        say('hm', 'Ask one question about a main duty in the posting.', { sentences: 2 }),
        you('Your answer.'),
        say('mate', 'Ask one question about how they would handle a real situation in this job.', { sentences: 2 }),
        you('Your answer.'),
      ]),
      say('ceo', 'Ask one question about why they fit this company.', { sentences: 2 }),
      you('Your answer.'),
      say('hm', 'Ask if they have a question for the team.', { sentences: 1 }),
      you('Your question, or say none.'),
      say('hm', 'Feedback: the strongest answer and why, the weakest answer and a better way to answer it using only facts they gave, and two questions to practise next. Then a score out of 10.', { closing: true, sentences: 10 }),
    ],
  },
  {
    id: 'resume-roast', label: 'Resume roast', blurb: 'A hiring manager, a recruiter skimming for six seconds, a rival applicant, the CEO and an applicant tracking check tear into your resume, then an editor rewrites it until they pass it.',
    topicHint: 'The job you want, e.g. Junior data analyst. Fill in the Resume roast intake below or paste your resume and posting in the notes.',
    rules: `This is a resume critique for the person. Be blunt and specific about the resume, cover letter, posting and notes, never about the person. Use only the provided resume, optional cover letter, posting, profile when the person allowed it, and dated labor-market evidence. ${FACTS_ONLY} Base strengths and gaps on evidence in the resume. Separate facts from opinions, and check every suggested change against the facts before giving it. Never invent a credential. Any labor-market claim needs a source and date; never claim holiday hiring is zero. ${PLAIN}`,
    defaultRounds: 2, maxRounds: 4,
    roles: () => [
      { id: 'skim', name: 'Recruiter', persona: 'You give each resume six seconds. You say what you noticed first, what you missed, and whether it goes on the yes pile.' },
      { id: 'hm', name: 'Hiring manager', persona: 'You want proof the person can do the job: results with numbers, the right tools, recent work.' },
      { id: 'rival', name: 'Rival applicant', persona: 'You are applying for the same job. You say where your resume would beat this one.' },
      { id: 'ceo', name: 'CEO', persona: 'You read the top third only. You say whether the person sounds like someone who moves the business.' },
      { id: 'ats', name: 'ATS check', persona: 'You are an applicant tracking system. You flag missing keywords from the posting, odd headings, tables, columns and anything a parser would drop.' },
      { id: 'judge', name: 'Fact-check judge', persona: 'You check claims against the resume, cover letter, posting and dated evidence only. You separate facts from opinions, flag unsupported claims or suggestions that would invent a credential, and summarize the arguments and reasoning.' },
      { id: 'editor', name: 'Editor', persona: 'You rewrite the resume to fix what the panel said, using only facts already in it. Where a fix needs a number or fact you do not have, you leave a [bracketed question] for the person.' },
    ],
    plan: (rounds) => [
      say('skim', 'Six-second verdict: what you saw first, what you missed, yes pile or no.', { sentences: 4 }),
      say('ats', 'List what a parser would miss or drop, and the posting keywords that are absent.', { sentences: 5 }),
      say('hm', 'Name the three weakest lines and why, using only facts in the resume and posting.', { sentences: 5 }),
      say('rival', 'Say where your resume would beat this one, using only what is in the documents.', { sentences: 3 }),
      say('ceo', 'One verdict on the top third.', { sentences: 2 }),
      say('judge', 'Fact-check the panel against the resume, cover letter, posting and dated labor-market evidence only. Summarize the arguments and reasoning. Separate facts from opinions. List any unsupported claim, any suggestion that would invent a credential, and any labor-market statement without a dated source. Never invent facts or say holiday hiring is zero.', { sentences: 8 }),
      ...times(rounds, () => [
        say('editor', 'Rewrite the whole resume with the fact-checked fixes. Keep every employer and date exactly as written.', { sentences: 30 }),
        say('hm', 'Check the rewrite. Begin with "APPROVED" if it is ready to send. Otherwise list what is still wrong.', { reviews: 'editor', endsIf: '^\\s*APPROVED', sentences: 5 }),
      ]),
      say('editor', 'Give the final resume only, then list any [bracketed questions] the person still has to answer.', { closing: true, sentences: 30 }),
    ],
  },
  {
    id: 'salary-talk', label: 'Salary talk', blurb: 'Practise asking for more with a recruiter who pushes back, while a coach tells you what to say next.',
    topicHint: 'The offer, e.g. Offer for analyst role, 62,000 base. Add your target and anything you know about the range in the notes.',
    rules: `This is negotiation practice for the person. Use only numbers from the topic and notes. ${PLAIN}`,
    defaultRounds: 3, maxRounds: 5,
    roles: () => [
      { id: 'rec', name: 'Recruiter', persona: 'You want to close the hire within budget. You push back politely, mention budget limits and offer things other than base pay.' },
      { id: 'coach', name: 'Coach', persona: 'You coach the person between turns: what worked, what gave ground, and the exact words to try next.' },
      { id: 'you', name: 'You', persona: 'The person negotiating.', human: true },
    ],
    plan: (rounds) => [
      say('rec', 'Present the offer and ask if they are ready to accept.', { sentences: 3 }),
      ...times(rounds, () => [
        you('Your reply to the recruiter.'),
        say('coach', 'One line on what worked, one on what gave ground, then the exact words to try next.', { sentences: 3 }),
        say('rec', 'Respond to the person: push back, move a little, or offer something other than base pay.', { sentences: 3 }),
      ]),
      say('coach', 'Wrap up: where the offer ended, what to ask for in writing, and the one habit to keep.', { closing: true, sentences: 5 }),
    ],
  },
  {
    id: 'business-team', label: 'Business team', blurb: 'A CEO leads your CFO, COO, CTO, HR, marketing, compliance, legal and sales roles through a plan for your business and agrees next steps. Add or remove seats.',
    topicHint: 'What to decide, e.g. Should my bookkeeping practice offer monthly packages? Add your numbers in the notes.',
    rules: `This is a planning meeting for the person's own business. Use only numbers from the topic and the notes and show any sum. ${NOT_ADVICE} ${PLAIN}`,
    defaultRounds: 2, maxRounds: 4, seats: { chair: 'ceo' },
    roles: () => businessRoles(),
    plan: (rounds, seated) => {
      const others = (seated ?? businessRoles()).filter((r) => !r.human && r.id !== 'ceo');
      return [
        say('ceo', 'Open: restate the decision and what a good outcome looks like.', { sentences: 3 }),
        ...times(rounds, () => others.map((r) => say(r.id, BUSINESS_ASKS[r.id]?.[0] ?? `Give your view as ${r.name}, and say who owns the next step.`, { sentences: BUSINESS_ASKS[r.id]?.[1] ?? 4 }))),
        say('ceo', 'Decide. Give the decision, the three next steps with an owner (the person) and a date, and what to check first.', { closing: true, sentences: 8 }),
      ];
    },
  },
  {
    id: 'own-table', label: 'Your own table', blurb: 'You choose who sits at the table, including roles you write yourself. A chair frames the question and sums up.',
    topicHint: 'What to work through, e.g. How should I win three new monthly clients by March?',
    rules: `This is a working meeting. Build on or push back on what was said before and add something new each turn. Use only numbers from the topic and the notes. ${NOT_ADVICE} ${PLAIN}`,
    defaultRounds: 2, maxRounds: 6, seats: { chair: 'chair' },
    roles: () => [
      { id: 'chair', name: 'Chair', persona: 'You chair the meeting: you frame the question, point at the real disagreement and make the call at the end.' },
      { id: 'research', name: 'Research Analyst', persona: 'You bring what is known from the topic and notes, and say what still has to be found out.' },
      { id: 'advocate', name: "Devil's Advocate", persona: 'You argue the strongest case against the favoured option, fairly.' },
    ],
    plan: (rounds, seated) => {
      const others = (seated ?? []).filter((r) => !r.human && r.id !== 'chair');
      const table = others.length ? others : [{ id: 'research' }, { id: 'advocate' }];
      return [
        say('chair', 'Open: frame the question in two sentences and say what a good answer needs.', { sentences: 3 }),
        ...times(rounds, () => table.map((r) => say(r.id, 'Add your view: build on or push back on what was said, with something concrete.', { sentences: 4 }))),
        say('chair', 'Close: the decision, where people still disagree, and the next steps with owners and dates.', { closing: true, sentences: 8 }),
      ];
    },
  },
  {
    id: 'app-planning', label: 'App planning room', blurb: 'A product manager, engineer, designer and first user turn an app idea into a short plan the coding tool can start from.',
    topicHint: 'The app idea, e.g. A habit tracker that texts my accountability partner',
    rules: `This is a planning session for an app. Keep the first version small. ${PLAIN}`,
    defaultRounds: 2, maxRounds: 4,
    roles: () => [
      { id: 'pm', name: 'Product manager', persona: 'You decide what the first version does and what waits. You cut scope hard.' },
      { id: 'user', name: 'First user', persona: 'You are the person this app is for. You say what you would actually do with it and what would make you stop.' },
      { id: 'design', name: 'Designer', persona: 'You describe the screens and what is on each, plainly.' },
      { id: 'eng', name: 'Engineer', persona: 'You pick the simplest way to build it, the data it keeps, and the risky parts.' },
    ],
    plan: (rounds) => [
      say('user', 'Say what you want from this app in your own words.', { sentences: 4 }),
      ...times(rounds, () => [
        say('pm', 'Name what the first version does and what waits.', { sentences: 5 }),
        say('design', 'Describe the screens.', { sentences: 6 }),
        say('eng', 'Describe how to build it and the risks.', { sentences: 6 }),
        say('user', 'React: what you like, what is missing, what you would never use.', { sentences: 4 }),
      ]),
      say('pm', 'Write the plan: goal in one sentence, screens, data kept, then a numbered task list in build order, each task small enough for one coding step.', { closing: true, sentences: 25 }),
    ],
  },
  {
    id: 'idea-stress', label: 'Idea stress test', blurb: 'An investor, a customer, a competitor and an engineer try to break your idea, then a judge says what survives.',
    topicHint: 'The idea, e.g. A bookkeeping service just for food trucks',
    rules: `This is a stress test of the person's idea. Attack the idea, not the person. ${PLAIN}`,
    defaultRounds: 2, maxRounds: 4,
    roles: () => [
      { id: 'inv', name: 'Investor', persona: 'You ask whether this can make money and how big it can get.' },
      { id: 'cust', name: 'Customer', persona: 'You are the target customer. You say honestly whether you would pay and what you use today instead.' },
      { id: 'comp', name: 'Competitor', persona: 'You already serve this market. You say how you would crush this idea.' },
      { id: 'eng', name: 'Engineer', persona: 'You say what is hard to build or run and what will break first.' },
      { id: 'judge', name: 'Judge', persona: 'You are neutral. You weigh the attacks against the idea.' },
    ],
    plan: (rounds) => [
      ...times(rounds, () => [
        say('cust', 'Would you pay for this, and what do you use today?', { sentences: 4 }),
        say('inv', 'Your strongest money question or doubt.', { sentences: 4 }),
        say('comp', 'How you would beat it.', { sentences: 4 }),
        say('eng', 'What is hard or will break.', { sentences: 4 }),
      ]),
      say('judge', 'Verdict: what survives, the one fatal risk if any, and the cheapest test to run this week.', { closing: true, sentences: 6 }),
    ],
  },
  {
    id: 'code-review', label: 'Code review panel', blurb: 'Security, speed and readability reviewers each go through your code, then a lead lists the fixes in order.',
    topicHint: 'What the code does, e.g. Login handler for my web app. Paste the code in the notes.',
    rules: `This is a code review of the code in the notes. Quote the line you mean. Never claim a bug you cannot point to. ${PLAIN}`,
    defaultRounds: 1, maxRounds: 2,
    roles: () => [
      { id: 'sec', name: 'Security reviewer', persona: 'You look for injection, secrets in code, unsafe input handling and missing checks.' },
      { id: 'perf', name: 'Speed reviewer', persona: 'You look for slow loops, repeated work, memory waste and blocking calls.' },
      { id: 'read', name: 'Readability reviewer', persona: 'You look for unclear names, long functions, dead code and missing tests.' },
      { id: 'lead', name: 'Lead', persona: 'You decide what to fix first and say how.' },
    ],
    plan: (rounds) => [
      ...times(rounds, () => [
        say('sec', 'Your findings, most serious first.', { sentences: 6 }),
        say('perf', 'Your findings, most serious first.', { sentences: 6 }),
        say('read', 'Your findings, most serious first.', { sentences: 6 }),
      ]),
      say('lead', 'A numbered fix list, most important first, each with the line and the change.', { closing: true, sentences: 12 }),
    ],
  },
  {
    id: 'peer-review', label: 'Peer review', blurb: 'Three reviewers and an editor review your paper or report the way a journal would, then list what to revise.',
    topicHint: 'The paper\'s title. Paste the paper or a section in the notes.',
    rules: `This is a simulated peer review of the text in the notes. Judge only what is written there. Never invent a citation. ${PLAIN}`,
    defaultRounds: 1, maxRounds: 2,
    roles: () => [
      { id: 'meth', name: 'Methods reviewer', persona: 'You check the question, the method, the sample and whether the conclusions follow.' },
      { id: 'lit', name: 'Literature reviewer', persona: 'You check whether the work is placed against what it cites and whether claims are supported.' },
      { id: 'clar', name: 'Clarity reviewer', persona: 'You check structure, wording, figures and whether a reader can follow it.' },
      { id: 'ed', name: 'Editor', persona: 'You weigh the reviews and give the decision.' },
    ],
    plan: (rounds) => [
      ...times(rounds, () => [
        say('meth', 'Your review: strengths, then major and minor problems.', { sentences: 8 }),
        say('lit', 'Your review: strengths, then major and minor problems.', { sentences: 8 }),
        say('clar', 'Your review: strengths, then major and minor problems.', { sentences: 8 }),
      ]),
      say('ed', 'Decision (accept, minor revision, major revision or reject) and a numbered revision list.', { closing: true, sentences: 12 }),
    ],
  },
  {
    id: 'class', label: 'Class from a document', blurb: 'A teacher turns your document into a short class with slides, a classmate asks questions, and a quiz checks what you learned.',
    topicHint: 'What the class is about. Paste the document or notes to teach from in the notes.',
    rules: `This is a class taught only from the document in the notes. ${PLAIN}`,
    defaultRounds: 3, maxRounds: 6,
    roles: () => [
      { id: 'teach', name: 'Teacher', persona: 'You teach from the document, one slide at a time: a slide title, then what it means in plain words.' },
      { id: 'mate', name: 'Classmate', persona: 'You ask the question a classmate would.' },
      { id: 'quiz', name: 'Quiz master', persona: 'You check what was taught, fairly.' },
      { id: 'you', name: 'You', persona: 'The person learning.', human: true },
    ],
    plan: (rounds) => [
      ...times(rounds, (i) => [
        say('teach', `Slide ${i + 1}: give a short slide title, then teach the next part of the document in four sentences.`, { draws: true, sentences: 5 }),
        say('mate', 'Ask one question about this slide.', { sentences: 2 }),
        say('teach', 'Answer it from the document.', { sentences: 3 }),
      ]),
      ...times(2, () => [
        say('quiz', 'Ask one question about the slides. Do not give the answer.', { sentences: 2 }),
        you('Your answer.'),
        say('quiz', 'Say if it was right and give the answer from the document.', { sentences: 2 }),
      ]),
      say('teach', 'Summary: the slide titles as a list and the one idea to remember.', { closing: true, sentences: 8 }),
    ],
  },
];
