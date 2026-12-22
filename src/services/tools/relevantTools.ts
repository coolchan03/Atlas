/**
 * Sending fewer tools makes the first reply faster: the model has to read every tool's description before it can start
 * answering. Of the tools you have switched on, this keeps the ones the message could plausibly need, plus any tool used
 * earlier in the chat (a follow-up like "and tomorrow?" needs the same tool again). Tools it knows nothing about (added by
 * servers) are always kept: they are routed separately. A message that needs no tool sends none of the built-in ones.
 */
import { severalParts } from '../../workflows/bigRequest';
import { EXTRA_TRIGGERS } from './extraTools';

const ASKS_FACT = /\b(who|what|when|where|which|how many|how much|latest|news|today|tonight|now|current|price|cost|score|weather|forecast|search|look up|find out|google|http|www\.|\.com)\b/i;

/**
 * Whether a message means to reach another person: "text my wife", "email Sam", "send a message to...", "tell him I am late", "call mum", "reply to Dana".
 * Not "tell me something", "text me the steps", "message me back" or "how to call a function": those ask the assistant to answer in the chat.
 */
const WHO = String.raw`(?![Mm]e\b|[Uu]s\b|[Yy]ou\b|[Ii]t\b|[Bb]ack\b)(?:my|mum|mom|dad|him|her|them|his|their|our|the (?:landlord|doctor|dentist|school|office|boss|team|plumber|bank)|\d|\+|[A-Z][a-z]+)`;
const REACH_VERB = new RegExp(String.raw`\b(?:[Tt]ext|[Ss][Mm][Ss]|[Ee]-?mail|[Mm]essage|[Dd][Mm]|[Cc]all|[Pp]hone|[Dd]ial|[Rr]ing|[Tt]ell|[Rr]eply to|[Rr]espond to)\s+${WHO}`);
const SEND_MESSAGE = /\b(?:send|write|draft)\s+(?:a |an |my |the )?(?:quick |short )?(?:text|sms|e-?mail|message)\b/i;
function reachesSomeone(message: string): boolean {
  return SEND_MESSAGE.test(message) || REACH_VERB.test(message);
}

/** A message about GitHub or a repository: repo files, branches, pull requests, publishing and Actions. */
const REPO_TALK = /\b(github|git ?hub|git repo|repo|repository|pull request|\bpr\b|merge|branch|commit|push|pull|upload|download|publish|release|workflow|actions?|pages)\b/i;

const TRIGGERS: Record<string, RegExp> = {
  manage_document: /\b(file|read|open|document|pdf|txt|csv|note|notes|contents?|spreadsheet|excel|word|powerpoint|save|write|edit|create|attachment|attached)\b/i,
  activate_skill: /./, // the model chooses from the enabled skill catalog for this task
  web_search: ASKS_FACT,
  read_url: /\b(http|www\.|\.com|\.org|link|url|article|page|website|site)\b/i,
  calculator: /\d|\b(calculate|compute|sum|total|percent|percentage|average|divide|multiply|plus|minus|times|tip|convert|squared|root)\b/i,
  random_number: /\b(random|randomly|coin ?flip|flip a coin|heads or tails|pick a (?:random )?(?:number|name|item|one|card|letter)|lucky number|lottery|shuffle|generate (?:a |an )?(?:random )?(?:number|code|pin|password)|draw (?:a |one )(?:random )?(?:number|card|name))\b/i,
  roll_dice: /\b(dice|\d*d\d+|roll (?:a |the |two |three |four |five |some )?(?:die|dice|\d*d\d+)|roll for|roll me)\b/i,
  study_math: /\b(mean|median|standard deviation|variance|t-?test|p-?value|regression|correlation|sample size|margin of error|convert|present value|future value|annuity|amortiz\w*|interest|compound|loan|mortgage|days (between|until)|how many days|npv|irr|solve|equation|quadratic|factor\w*|gcd|lcm|prime|permutation|combination|percent\w*|fraction|area|perimeter|volume|circumference|hypotenuse|pythag\w*|calculate|compute)\b/i,
  science_data: /\b(element|periodic table|atomic (mass|number|weight)|molar|mole|moles|molecul\w*|formula|ph of|acid|chemistry|chemical|avogadro|speed of light|gravitational|planck|boltzmann)\b/i,
  study_helpers: /\b(study plan|exam|rubric|apa|mla|reference list|references|citation|cite|literature (review|matrix)|dissertation|syllabus|schedule my studying|readab\w*|reading level|grade level|word count|essay|paragraph|grammar|proofread)\b/i,
  find_image: /\b(picture|pictures|image|images|photo|photos|diagram|map of|illustrat\w*|show me (a|an|the)|what does .* look like|looks? like|anatomy|parts of (a|an|the)|structure of|label(l)?ed|how does .* work|explain (how|what))\b/i,
  get_current_datetime: /\b(time|date|day|today|tomorrow|yesterday|week|month|year|now|when|o'clock|am|pm|deadline|age|old)\b/i,
  get_device_info: /\b(battery|storage|memory|ram|device|phone|space|charging|free)\b/i,
  search_knowledge_base: /./, // handled below: kept whenever the project has documents
  update_project_document: /\b(update|add|note|log|progress|document|append|write down|record)\b/i,
  save_story_bible: /\b(story bible|bible|characters?|places?|timeline|lore|world rules?|rules of the world|continuity)\b/i,
  coding_task: /\b(code|coding|build|fix|bug|error|refactor|implement|website|web ?page|html|css|javascript|typescript|python|react|component|function|script|api|screen|route|rename|debug|compile|tests?|unit test|feature|improve|polish)\b/i,
  search_code: /\b(find|search|where|locate|look for|symbol|usage|usages|reference|references|definition|defined|import|imports|function|class|component|code|file)\b/i,
  run_code: /\b(run|execute|test|tests|try|check|build|compile|script|snippet|node|python|output|error|console)\b/i,
  run_checks: /\b(test|tests|lint|typecheck|type check|build|check|verify|validate|import|regression|failing|pass|passes)\b/i,
  check_page: /\b(page|site|website|browser|screenshot|render|preview|open|click|load|url|http|localhost)\b/i,
  step_plan: /\b(plan|steps?|step by step|first|then|next|break (it )?down|roadmap|approach)\b/i,
  build_gate_plan: /\b(gate|build|check|verify|before (a )?(push|commit|release)|ready to)\b/i,
  draft_coding_rule: /\b(rule|always|never|coding rule|instruction)\b/i,
  list_files: /\b(file|files|folder|directory|document|documents|download|downloads|list|show me what)\b/i,
  read_file: /\b(file|read|open|document|pdf|txt|csv|note|notes|contents?)\b/i,
  read_attached_document: /\b(attachment|attached|document|pdf|word|spreadsheet|excel|workbook|file|statement|transaction|ledger|deposit|withdrawal|payment|account|reconcil\w*|balance|closing|page|section|earlier|later|beginning|ending|last|first|specific|find|search|look for|locate)\b/i,
  write_file: /\b(write|save|create|make|edit|file|document|markdown|csv|note|export|draft)\b/i,
  edit_presentation: /\b(edit|change|fix|replace|update|revise)\b[^.]{0,40}\b(pptx|powerpoint|slides?|deck|presentation)\b/i,
  edit_spreadsheet: /\b(edit|change|set|fill|update|fix)\b[^.]{0,40}\b(xlsx|excel|spreadsheet|cells?|workbook|sheet)\b/i,
  git_pull_request: /\b(pull request|pr|merge request|push (it|the branch|my changes)|open a pr)\b/i,
  edit_pdf: /\b(edit|change|rotate|turn|remove|delete|move|reorder|add|insert|merge|join|combine|stamp|write|fix|replace)\b[^.]{0,50}\bpdfs?\b|\bpdfs?\b[^.]{0,50}\b(pages?|rotate|merge|reorder)\b/i,
  create_document: /\b(make|create|write|draft|new|build|generate)\b[^.]{0,40}\b(docx|word (?:doc|document|file)|word)\b/i,
  create_spreadsheet: /\b(make|create|new|build|generate|put)\b[^.]{0,40}\b(xlsx|excel|spreadsheet|workbook)\b/i,
  create_presentation: /\b(make|create|new|build|generate)\b[^.]{0,40}\b(pptx|powerpoint|deck|slides|presentation)\b/i,
  edit_document: /\b(edit|change|fix|replace|update|revise)\b[^.]{0,40}\b(docx|word|document|doc|file)\b/i,
  youtube_transcript: /\b(youtube|youtu\.be|video transcript|transcript of (the|this) video|notes from (the|this) video)\b/i,
  statement_to_csv: /\b(bank statement|statement to csv|convert .{0,30}statement|statement.{0,20}(csv|spreadsheet)|reconcile)\b/i,
  game_sheet: /\b(character sheet|hit points|\bhp\b|inventory|my (items|allies)|text adventure|tabletop|dungeon|campaign)\b/i,
  build_mini_app: /\b(mini[- ]?app|prototype|little (app|tool|page)|small (app|tool|page)|build me (an? )?(app|tool|page|calculator|tracker))\b/i,
  people_crm: /\b(keep in touch|check in|follow up|contact|client|clients|crm|catch up|reach out|who (should|do) i)\b/i,
  query_database: /\b(database|databases|sqlite|sql|table|tables|query|records|\.db)\b/i,
  run_shell: /\b(command|powershell|terminal|shell|run|install|npm|git|build|compile|script|folder|directory|tests?|pip|dotnet|cargo)\b/i,
  create_web_page: /\b(web ?page|website|html|landing|site|page)\b/i,
  open_file: /\b(open|show|view|display)\b/i,
  calendar_events: /\b(calendar|event|events|meeting|schedule|agenda|appointment|busy|free|plans|week|tomorrow|today)\b/i,
  add_calendar_event: /\b(calendar|event|meeting|appointment|schedule|remind|reminder|book|add)\b/i,
  my_location: /\b(where am i|location|gps|near|nearby|how far|direction|which way|camp|car|waypoint|coordinates|altitude)\b/i,
  learned_knowledge: /./, // kept whenever it is switched on: only the talk chat with a learning AI switches it on
  standards_check: /\b(fasb|asu|asc\s*\d{3}|gaap|accounting standards?|standard update|codification|ifrs|out ?of ?date|outdated|latest (rule|standard|guidance)|new (rule|standard)|textbook)\b/i,
  source_updates: /\b(updates?|updated|newer|newest|latest|new version|amend(?:ed|ment)?|supersed(?:ed|es)|still (?:good )?law|overrul(?:ed|ing)|revers(?:ed|al)|out ?of ?date|outdated|current|look for|check (?:for|if|whether))\b/i,
  case_status: /\b(good law|still (?:valid|good|binding)|overrul(?:ed|ing)|revers(?:ed|al)|vacat(?:ed|ur)|abrogat\w*|supersed\w*|later treatment|subsequent (?:history|treatment)|cited by|citator|shepardi[sz]e)\b|\bvs?\.?\s+[A-Z]/i,
  add_source: /\b(add|save|include|put|import)\b.{0,40}\b(project|source|document|page|it|that|this|them)\b/i,
  drug_label: /\b(medicine|medication|drug|dose|dosage|ibuprofen|acetaminophen|tylenol|advil|aspirin|antibiotic|side effects?|interact(s|ion|ions)?|prescription|over[- ]the[- ]counter|otc|mg)\b/i,
  make_music: /\b(music|song|tune|melody|compose|composer|instrumental|soundtrack|beat|jingle|lullaby|ambient|jazz|lo-?fi|play me|background (music|sound))\b/i,
  list_maps: /\b(maps?|map files?|offline maps?|\.map|mapsforge)\b/i,
  map_places: /\b(near|nearby|nearest|closest|around here|around me|close by|hospital|clinic|pharmacy|gas station|fuel|cafe|coffee|restaurant|campground|campsite|trailhead|peak|shelter|water source|store|shop|where is|find a|is there a)\b/i,
  remember: /\b(remember|don't forget|keep in mind|my name|i am|i'm|i like|i prefer|i live|i work|allergic|birthday)\b/i,
  work_in_steps: { test: severalParts } as RegExp,
  ask_specialist: { test: (m: string) => require('../agentConsult').specialistRelevant(m) } as unknown as RegExp,
  make_helper: /\b(make|build|create|set up|write)\b.{0,30}\b(helper|multi-?step|workflow|template|reusable|repeatable)\b|\b(helper|multi-?step)\b.{0,20}\b(for|that|which)\b/i,
  schedule_task: /\b(remind|reminder|schedule|every (day|morning|evening|night|week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|daily|weekly|each (day|morning|week)|tomorrow at|at \d|alarm|notify)\b/i,
  draft_message: { test: reachesSomeone } as RegExp,
  ask_person: /\b(ask me|check with me|which (one|do you)|do you want|should i|would you like|prefer)\b/i,
  read_receipt: /\b(receipt|invoice|bill|total|vendor|paid|tax|purchase)\b/i,
  check_expense: /\b(expense|expenses|receipt|reimburs\w*|policy|claim|spent)\b/i,
  contractor_report: /\b(contractor|1099|payee|payments? to|paid (?:a |the )?(?:contractor|freelancer|subcontractor))\b/i,
  month_end_status: /\b(month[- ]end|close the month|close (the )?books|month close|lock the month)\b/i,
  tax_year_gaps: /\b(tax[- ]year|tax (folder|documents?|papers?|return)|missing (tax )?(documents?|forms?)|w-?2|1099|tax season)\b/i,
  literature_table: /\b(literature|sources? (agree|disagree|conflict)|across (the )?(studies|papers|sources)|contradict\w*|meta-?analysis|claims? (across|from))\b/i,
  replication_plan: /\b(replicat\w*|reproduc\w*|rerun (the )?(code|paper|results)|released code|paper'?s? (code|results|numbers))\b/i,
  plan_worktree: /\b(worktree|separate (branch|checkout|copy)|isolated (branch|checkout)|without touching (the )?main)\b/i,
  check_writing_style: /\b(humani[sz]e|sounds? (like )?(an? )?(ai|robot|chatgpt)|ai[- ]?(sounding|written|generated) (text|writing|draft)|check (my |the )?(writing )?style|em dash(es)?|read(s)? (more )?(natural|human))\b/i,
  pr_checklist: /\b(pull request|\bPR\b|pre-?pr|review (the |my )?(diff|change|changes|patch)|ready to merge)\b/i,
  review_skill: /\b(skill|SKILL\.md|skill file)\b.{0,40}\b(review|check|lint|good|right|correct|valid)\b|\b(review|check|lint)\b.{0,30}\bskill\b/i,
  triage_log: /\b(stack trace|traceback|crash(?:ed|es|ing)?|exception|device log|debug log|error log)\b/i,
  invoice_total: /\b(invoices?|total (of|for) the (lines|items)|sum of (the )?(lines|items)|line items?)\b/i,
  read_spreadsheet: /\b(csv|spreadsheet|excel|xlsx|sheet|rows?|columns?)\b/i,
  clipboard_copy: /\b(clipboard|copy)\b/i,
  share_text: /\b(share|share sheet)\b/i,
  // Reading tools (github_repos, github_list, github_read, github_prs, github_runs, github_workflows,
  // github_status, github_account_repos) have no trigger, so a GitHub project always has them on offer.
  // The changing tools below are kept only when the message is about GitHub or a repo.
  github_write: REPO_TALK,
  github_upload: REPO_TALK,
  github_download: REPO_TALK,
  github_pull: REPO_TALK,
  github_publish: REPO_TALK,
  github_open_pr: REPO_TALK,
  github_merge_pr: REPO_TALK,
  github_run_workflow: REPO_TALK,
  github_create_repo: REPO_TALK,
};

/**
 * Tool names that ran without failing in the last messages of a chat: they stay on offer for a follow-up like "and tomorrow?".
 * A call whose result says it failed is not carried over, so a tool that did not work is not sent again and again.
 */
export function toolsUsedInChat(messages: Array<{ role?: string; content?: unknown; toolCallId?: string; toolCalls?: Array<{ id?: string; name?: string }> }>, lastMessages = 10): string[] {
  const recent = messages.slice(-lastMessages);
  const failed = new Set<string>();
  for (const m of recent) {
    if (m.role === 'tool' && typeof m.toolCallId === 'string' && typeof m.content === 'string' && /^Tool "[^"]+" failed \(/.test(m.content)) failed.add(m.toolCallId);
  }
  const names: string[] = [];
  for (const m of recent) {
    for (const call of m.toolCalls ?? []) {
      if (!call?.name) continue;
      if (call.id && failed.has(call.id)) continue;
      names.push(call.name);
    }
  }
  return names;
}

/** Tools worth sending with this message. `used` are tool names already used in the chat without failing. */
export function relevantTools(message: string, enabled: string[], opts: { used?: string[]; projectHasDocs?: boolean; chatHasAttachments?: boolean; codingChat?: boolean; gameChat?: boolean } = {}): string[] {
  const used = new Set(opts.used ?? []);
  return enabled.filter((tool) => {
    if (used.has(tool)) return true;
    // A coding chat always has the tools it works with, so short follow-ups like "continue" still work.
    if (opts.codingChat && (tool === 'coding_task' || tool === 'coding_tasks' || tool === 'search_code')) return true;
    // A game-master chat rolls the dice for story actions, so its own tools stay on offer for every message.
    if (opts.gameChat && (tool === 'roll_dice' || tool === 'remember')) return true;
    if (tool === 'manage_document' && opts.chatHasAttachments) return true;
    const trigger = TRIGGERS[tool] ?? EXTRA_TRIGGERS[tool];
    if (!trigger) return true; // not a built-in tool: kept (servers' tools are routed on their own)
    if (tool === 'read_attached_document' && opts.chatHasAttachments) return true;
    if (tool === 'search_knowledge_base' || tool === 'update_project_document') return !!opts.projectHasDocs; // in a project they are always on offer
    return trigger.test(message);
  });
}
