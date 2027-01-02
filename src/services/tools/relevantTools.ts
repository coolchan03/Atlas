/**
 * Sending fewer tools makes the first reply faster: the model has to read every tool's description before it can start
 * answering. Of the tools you have switched on, this keeps the ones the message could plausibly need, plus any tool used
 * earlier in the chat (a follow-up like "and tomorrow?" needs the same tool again). Tools it knows nothing about (added by
 * servers) are always kept: they are routed separately. A message that needs no tool sends none of the built-in ones.
 */
import { severalParts } from '../../workflows/bigRequest';
import { EXTRA_TRIGGERS } from './extraTools';

const ASKS_FACT = /\b(who|what|when|where|which|how many|how much|latest|news|today|tonight|now|current|price|cost|score|weather|forecast|search|look up|find out|google|http|www\.|\.com)\b/i;

/** Wording that explicitly asks the assistant to use the web, even when the topic itself has no time word. */
const EXPLICIT_WEB_RESEARCH = /\b(?:search|look(?:\s+(?:it|this|that|them))?\s+up|check|browse|scan|read)\b[^.\n]{0,40}\b(?:the\s+)?(?:web|internet|online|google|webpages?|websites?|sources?)\b|\b(?:web\s*search|search\s+online|search\s+the\s+internet|google\s+(?:it|this|for))\b|\bfind\b[^.\n]{0,30}\b(?:sources?|articles?|webpages?|links?|evidence)\b|\b(?:verify|fact[- ]?check|double[- ]?check)\b[^.\n]{0,30}\b(?:online|on the web|with sources?)\b|\bresearch\b[^.\n]{0,40}\b(?:online|on the web|with sources?|sources?)\b|\buse\s+(?:the\s+)?web\s+(?:search|to)\b/i;

/** True when the person plainly asked for web research. Pure, so every provider can be tested with it. */
export function mustUseWebResearch(message: string): boolean {
  return EXPLICIT_WEB_RESEARCH.test(message);
}

/**
 * A note for the prompt when the person asked for web research and a research tool is enabled. It stops a model
 * from refusing to browse or answering from memory, and requires a precise tool failure instead of invented facts.
 */
export function webResearchDirective(message: string, enabledTools: string[]): string {
  if (!mustUseWebResearch(message)) return '';
  const tools = ['web_search', 'agent_reach', 'deep_research', 'x_search'].filter((tool) => enabledTools.includes(tool));
  if (!tools.length) return '';
  const names = tools.map((tool) => `"${tool}"`).join(' or ');
  return `\n\nWEB RESEARCH REQUEST: The person explicitly asked for web research. You must call ${names} before you answer facts that depend on current or external information. Do not say you cannot browse or refuse because you are offline while these tools are listed. If the tool fails, report the exact tool failure; never invent results or sources.`;
}

/**
 * Whether a message means to reach another person: "text my wife", "email Sam", "send a message to...", "tell him I am late", "call mum", "reply to Dana".
 * Not "tell me something", "text me the steps", "message me back" or "how to call a function": those ask the assistant to answer in the chat.
 */
const WHO = String.raw`(?![Mm]e\b|[Uu]s\b|[Yy]ou\b|[Ii]t\b|[Bb]ack\b)(?:my|mum|mom|dad|him|her|them|his|their|our|the (?:landlord|doctor|dentist|school|office|boss|team|plumber|bank)|\d|\+|[A-Z][a-z]+)`;
const REACH_VERB = new RegExp(String.raw`\b(?:[Tt]ext|[Ss][Mm][Ss]|[Ee]-?mail|[Mm]essage|[Dd][Mm]|[Cc]all|[Pp]hone|[Dd]ial|[Rr]ing|[Tt]ell|[Rr]eply to|[Rr]espond to)\s+${WHO}`);
const SEND_MESSAGE = /\b(?:send|write|draft)\b[^.]{0,30}\b(?:text|sms|e-?mails?|messages?|follow[- ]?up)\b|\bby (?:e-?mail|text)\b|\bwrite back\b|\be-?mail it to\b|\blet (?:my \w+|him|her|them|[A-Z][a-z]+) know\b|\b(?:answer|respond to|reply to)\b[^.]{0,40}\b(?:e-?mails?|messages?|complaint|client|customer|urgent)\b/i;
function reachesSomeone(message: string): boolean {
  return SEND_MESSAGE.test(message) || REACH_VERB.test(message);
}

/** A message about GitHub or a repository: repo files, branches, pull requests, publishing and Actions. */
const REPO_TALK = /\b(github|git ?hub|git repo|repo|repository|pull request|\bpr\b|merge|branch|commit|push|pull|upload|download|publish|release|workflow|actions?|pages)\b/i;

/** A message about using a website in a browser: pages, links, buttons and forms. */
const BROWSER_TALK = /\b(browser|web ?site|web ?page|webpage|webmail|click|scroll|fill (?:in|out)|log ?in|sign ?in|sign ?up|navigate|visit|tab|button|link)\b|\b(?:go to|open)\b[^.]{0,30}\b(?:site|website|page|link|url)\b|https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|org|net|io|gov|edu|co|uk|de)\b/i;

/** A message about a project's research library: sources, references, passages and documents. */
const LIBRARY_TALK = /\b(library|libraries|source|sources|reference|references|cite|citation|quote|passage|chapter|papers?|research|literature|evidence)\b/i;

/** Tools that have no trigger on purpose: the model picks them on any message when they are on. */
const ALWAYS_ON_TOOLS = new Set([
  'activate_skill', 'learned_knowledge', 'read_tool_output',
  'github_repos', 'github_list', 'github_read', 'github_prs', 'github_workflows', 'github_runs', 'github_account_repos', 'github_status',
]);

/** Read on first use, not at module load, so an import cycle cannot leave the set empty. */
let builtInToolIds: Set<string> | undefined;
const isBuiltInTool = (name: string): boolean => (builtInToolIds ??= new Set((require('./registry') as typeof import('./registry')).AVAILABLE_TOOLS.map((t) => t.id))).has(name);

const TRIGGERS: Record<string, RegExp> = {
  manage_document: /\b(file|read|open|document|pdf|txt|csv|note|notes|contents?|spreadsheet|excel|word|powerpoint|save|write|edit|create|attachment|attached)\b|\b(slides?|deck|workbook|sheet|template|letter|resume|report|log|append|export|store)\b/i,
  activate_skill: /./, // the model chooses from the enabled skill catalog for this task
  web_search: { test: (message: string) => ASKS_FACT.test(message) || mustUseWebResearch(message) || /\b(online|reviews|contact (info|details)|openings)\b/i.test(message) } as unknown as RegExp,
  agent_reach: /\b(agent ?reach|reddit|xiaohongshu|bilibili|v2ex|linkedin|xueqiu|xiaoyuzhou|youtube|instagram|twitter|facebook|boss|github)\b/i,
  read_url: /\b(http|www\.|\.com|\.org|link|url|article|page|website|site)\b/i,
  calculator: /(?:\d[\d,.]*\s*(?:[+\-*/×÷^%]|percent\b)|\b(?:calculate|compute|sum|total|percent|percentage|average|divide|multiply|plus|minus|times|divided|multiplied|tip|convert|squared|square root|root of)\b|\d\s*[x×]\s*\d)|\badd\s+[\d.,]+\s+(and|to|plus)\s+[\d.,]+/i,
  random_number: /\b(random|randomly|coin ?flip|flip a coin|heads or tails|pick a (?:random )?(?:number|name|item|one|card|letter)|lucky number|lottery|shuffle|generate (?:a |an )?(?:random )?(?:number|code|pin|password)|draw (?:a |one )(?:random )?(?:number|card|name))\b/i,
  roll_dice: /\b(dice|\d*d\d+|roll (?:a |the |two |three |four |five |some )?(?:die|dice|\d*d\d+)|roll for|roll me)\b/i,
  study_math: /\b(mean|median|standard deviation|variance|t-?test|p-?value|regression|correlation|sample size|margin of error|convert|present value|future value|annuity|amortiz\w*|interest|compound|loan|mortgage|days (between|until)|how many days|npv|irr|solve|equation|quadratic|factor\w*|gcd|lcm|prime|permutation|combination|percent\w*|fraction|area|perimeter|volume|circumference|hypotenuse|pythag\w*|calculate|compute)\b/i,
  analysis: /\b(sensitivity|tornado|decision (tree|analysis|matrix)|payoff|expected value|delphi|critical path|cpm|pert|queu\w*|wait(ing)? (time|line)|eoq|order quantity|reorder|safety stock|linear program\w*|optimi[sz]\w*|monte carlo|simulat\w*|a\/b|ab test|split test|forecast\w*|time series|seasonal\w*|cluster\w*|segment(ation)?|classif\w*|logistic|chi.?square|regression|econometric\w*|difference.in.differences|instrumental variable|2sls|npv|irr|payback|sensitivity|periodic table|atomic (mass|number|weight)|molar\w*|mole|moles|ph of|acid|base|chemistry|chemical|physics|ohms?'?s? law|volts?|voltage|electric current|resistance|electric power|watts?|kinematics|acceleration|velocity|speed and distance|kinetic energy|half[- ]life|radioactive|decay|dilut\w*|molarity|concentration|escape velocity|orbital period|orbit\w*|astronomy|astrophysic\w*|population (growth|doubles?|size)|doubling time|growth rate|bacteria|biology|dew point|humidity|wind chill|meteorology|weather station|earthquake|richter|seismic|earthscience|earth science|geology|physical constant|unit converter|convert .{0,30} (length|mass|volume|speed|temperature)|solve .{0,20}equation|quadratic|percentage|fractions?|whole numbers|geometry|area|perimeter|volume|circumference|days between|date range|loan|mortgage|savings|present value|future value|sample size|margin of error|t-?test|regression)\b/i,
  test_hypothesis: /\b(hypothes\w*|correlat\w*|does .{3,80}\b(affect|predict|cause|relate|influence|impact)\b|is .{3,80}\b(linked|related|correlated) (to|with))\b/i,
  public_data: /\b(exchange rate|currency|convert [\d.,]+ ?[a-z]{3}\b|inflation|unemployment|gdp|interest rates?|treasury|public holidays?|bank holidays?|federal register|regulation|crypto|bitcoin|earthquakes?|define|definition of|research papers?|stack overflow|hacker news|github repositor\w*)\b/i,
  science_data: /\b(element|periodic table|atomic (mass|number|weight)|molar|mole|moles|molecul\w*|formula|ph of|acid|chemistry|chemical|avogadro|speed of light|gravitational|planck|boltzmann)\b/i,
  study_helpers: /\b(study plan|exam|rubric|apa|mla|reference list|references|citation|cite|literature (review|matrix)|dissertation|syllabus|schedule my studying|readab\w*|reading level|grade level|word count|essay|paragraph|grammar|proofread)\b|\b(study (notes|guide)|flash ?cards|quiz)\b/i,
  find_image: /\b(picture|pictures|image|images|photo|photos|diagram|map of|illustrat\w*|what does .* look like|looks? like|anatomy|parts of (a|an|the)|structure of|label(l)?ed)\b/i,
  get_current_datetime: /\b(time|date|day|today|tomorrow|yesterday|week|month|year|now|when|o'clock|deadline|age|old|\d{1,2}\s*(?:am|pm))\b/i,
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
  list_files: /\b(file|files|folder|directory|document|documents|download|downloads|list|show me what)\b|\b(pdfs?|spreadsheets?)\b/i,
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
  build_mini_app: /\b(mini[- ]?app|prototype|little (app|tool|page)|small (app|tool|page)|build me (an? )?(app|tool|page|calculator|tracker))\b|\b(build|make|create)\b[^.]{0,40}\b(app|tool|tracker)\b/i,
  people_crm: /\b(keep in touch|check in|follow up|contact|client|clients|crm|catch up|reach out|who (should|do) i)\b|\b(contacts|contacted|customers)\b|\b(remind me who|last (talk|spoke|saw|met))\b/i,
  query_database: /\b(database|databases|sqlite|sql|table|tables|query|records|\.db)\b/i,
  run_shell: /\b(command|powershell|terminal|shell|run|install|npm|git|build|compile|script|folder|directory|tests?|pip|dotnet|cargo)\b/i,
  create_web_page: /\b(web ?page|website|html|landing|site|page)\b/i,
  open_file: /\b(open|show|view|display)\b/i,
  calendar_events: /\b(calendar|event|events|meeting|schedule|agenda|appointment|busy|free|plans|week|tomorrow|today)\b|\b(anything|what'?s|what is)\b[^.]{0,20}\b(on )?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  calendar_helper: /\b(calendar|holiday|holidays|weekday|week number|month grid|date range|days (between|until|from)|add days|next holiday|mother'?s day|father'?s day|thanksgiving|christmas|easter|black friday|cyber monday|small business saturday|giving tuesday|secretary'?s day|administrative professionals|boss'?s day|donut day|pi day|earth day|bank holiday|observance|perpetual)\b/i,
  business_playbook: /\b(business|start(?:ing)? a business|entrepreneur|small business|social media|marketing|instagram|tiktok|facebook|linkedin|youtube|pinterest|threads|reddit|subreddit|subreddits|facebook groups?|posting (?:time|times|schedule|calendar)|content calendar|bookkeeping|taxes|tax|procurement|purchasing|vendor|finances?|cash flow|management|planning|problem solving|swot|okr|pricing|sales|startup)\b|\b(price|prices|charg(e|ing)|okrs?|customers?|brand(ing)?|logo|market(ing)?|product launch|hir(e|ing)|employees?|insurance)\b/i,
  business_desk: /\b(repurpose|variants?|utm|campaign link|tracking link|proposal|discovery call|onboarding|check[- ]?in template|client template|weekly (pipeline )?review|pipeline review|monthly snapshot|campaign review|after[- ]campaign|follow[- ]?ups?)\b/i,
  add_calendar_event: /\b(calendar|event|meeting|appointment|schedule|remind|reminder|book|add)\b|\b(lunch|dinner|block (out )?(\w+ )?(hours?|time)|pencil in|note it down)\b/i,
  edit_calendar_event: /\b(calendar|event|meeting|appointment|schedule|move|reschedule|change|cancel|update|edit)\b/i,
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
  remember: /\b(remember|don't forget|keep in mind|my name|i am|i'm|i like|i prefer|i live|i work|allergic|birthday)\b|\b(for future reference|from now on|note that i)\b/i,
  work_in_steps: { test: severalParts } as RegExp,
  ask_specialist: { test: (m: string) => require('../agentConsult').specialistRelevant(m) } as unknown as RegExp,
  make_helper: /\b(make|build|create|set up|write)\b.{0,30}\b(helper|multi-?step|workflow|template|reusable|repeatable)\b|\b(helper|multi-?step)\b.{0,20}\b(for|that|which)\b/i,
  schedule_task: /\b(remind|reminder|schedule|every (day|morning|evening|night|week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|daily|weekly|each (day|morning|week)|tomorrow at|at \d|alarm|notify)\b|\b(reminders|ping me|when it'?s \d)\b/i,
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
  // Browser tools: only offered when the message is about a website or a browser action.
  browse_open: BROWSER_TALK,
  browse_read: BROWSER_TALK,
  browse_click: BROWSER_TALK,
  browse_click_text: BROWSER_TALK,
  browse_type: BROWSER_TALK,
  browse_fill: BROWSER_TALK,
  browse_wait: BROWSER_TALK,
  browse_key: BROWSER_TALK,
  browse_tabs: BROWSER_TALK,
  browse_autofill: BROWSER_TALK,
  browse_scroll: BROWSER_TALK,
  browse_back: BROWSER_TALK,
  browse_resume: /\b(continue|resume|done|finished|typed|entered|captcha|verification code|password|upload|payment|ready)\b/i,
  morning_digest: /\b(morning|digest|briefing|daily brief|catch me up|what'?s new|today'?s (?:news|plan|summary)|summary of (?:my|the) day)\b/i,
  queue_for_approval: /\b(queue|approve|approval|outbox|send later|review (?:it|this|the draft))\b/i,
  write_pdf: /\b(pdf|save as pdf|export|printable)\b/i,
  start_role: /\b(role|hire|delegate|hand (?:this|it) off|task list|worker|agent that|assistant that)\b/i,
  role_status: /\b(role|task list|how is .* going|check (?:on|the) (?:role|task|job))\b/i,
  answer_role: /\b(role|answer (?:the|its|a) question|reply to the role)\b/i,
  needs_person: /\b(role|needs? (?:me|you|a person|help)|waiting (?:for|on)|blocked)\b/i,
  stop_role: /\b(?:stop|cancel|end|abort|quit)\b[^.]{0,30}\b(?:role|task|job|worker|run)\b/i,
  check_continuity: /\b(contradict\w*|inconsisten\w*|continuity|timeline|does (?:this|it) match|same (?:name|age|place))\b/i,
  check_docs_drift: /\b(docs?|documentation|readme|drift|out ?of ?date|outdated|in sync)\b/i,
  check_chapter_budgets: /\b(chapters?|words? (?:per|for) chapter|word count|budget|book length|too long|too short)\b/i,
  export_book: /\b(export|book|manuscript|epub|docx|download)\b/i,
  lesson_slides: /\b(slides?|lesson|deck|presentation|powerpoint|pptx|teach|class)\b/i,
  check_pass_rates: /\b(pass rates?|passing|students?|test scores?|grades?|quiz|exam results?)\b/i,
  fill_about_from_resume: /\b(resume|cv|about me|profile|fill (?:in|out)|bio)\b/i,
  review_resume: /\b(resume|cv|review|feedback|improve)\b/i,
  tailor_to_posting: /\b(resume|cv|tailor|job|posting|application|cover letter)\b/i,
  search_offline_library: /\b(offline|encyclopedia|wikipedia|wiki|repair guide|ifixit|travel guide|medical wiki|look up)\b/i,
  library_search: LIBRARY_TALK,
  library_find_reference: LIBRARY_TALK,
  library_read: LIBRARY_TALK,
  library_versions: LIBRARY_TALK,
  library_related: LIBRARY_TALK,
  library_status: LIBRARY_TALK,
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
  // A failed call, a specialist the person declined, and "no other agent fits" are not useful to repeat on the next message.
  const NO_RESULT = /^(?:Tool "[^"]+" failed \(|The user did not want to ask\b|No other agent fits\b)/;
  for (const m of recent) {
    if (m.role === 'tool' && typeof m.toolCallId === 'string' && typeof m.content === 'string' && NO_RESULT.test(m.content)) failed.add(m.toolCallId);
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
export function relevantTools(message: string, enabled: string[], opts: { used?: string[]; projectHasDocs?: boolean; chatHasAttachments?: boolean; codingChat?: boolean; gameChat?: boolean; forceKeep?: string[] } = {}): string[] {
  const used = new Set(opts.used ?? []);
  const forceKeep = new Set(opts.forceKeep ?? []);
  return enabled.filter((tool) => {
    if (used.has(tool)) return true;
    if (forceKeep.has(tool)) return true;
    // A coding chat always has the tools it works with, so short follow-ups like "continue" still work.
    if (opts.codingChat && ['coding_task', 'coding_tasks', 'search_code', 'run_code', 'run_checks', 'run_shell'].includes(tool)) return true;
    // A game-master chat rolls the dice for story actions, so its own tools stay on offer for every message.
    if (opts.gameChat && (tool === 'roll_dice' || tool === 'remember')) return true;
    if (tool === 'manage_document' && opts.chatHasAttachments) return true;
    const trigger = TRIGGERS[tool] ?? EXTRA_TRIGGERS[tool];
    // No trigger: tools on purpose (skills, GitHub reads) stay; tools added by servers are kept (they are routed on their own);
    // any other built-in tool without a trigger is only offered when the message names it.
    if (!trigger) return ALWAYS_ON_TOOLS.has(tool) || !isBuiltInTool(tool) || new RegExp(`\\b${tool}\\b`, 'i').test(message);
    if (tool === 'read_attached_document' && opts.chatHasAttachments) return true;
    if (tool === 'search_knowledge_base' || tool === 'update_project_document') return !!opts.projectHasDocs; // in a project they are always on offer
    return trigger.test(message);
  });
}
