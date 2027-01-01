/**
 * Search across the app: chats (titles and what was said), projects, downloaded models, and the screens and settings
 * pages (found by their name or by what people call them: "dark mode", "delete files", "PIN"). Pure, so ranking is tested
 * without a device. Locked chats and the hidden course project are never searched.
 */
export type SearchKind = 'screen' | 'setting' | 'chat' | 'project' | 'model' | 'document' | 'agent' | 'tool';
export interface SearchHit { kind: SearchKind; id: string; title: string; detail?: string; route: string; params?: object; icon: string; score: number }

import type {RootStackParamList} from '../navigation/types';
import { currentTarget, shownOnly, type BuildTarget } from '../platform/featureSupport';
import { SETTINGS_INDEX } from './settingsIndex.generated';

/** Screens added with registerScreen (extraScreens.ts) are not in RootStackParamList, so they are named here. */
type RegisteredRoute = 'Jobs' | 'MyPractice' | 'Watchers' | 'GameSheets' | 'CanvasWidget' | 'PdfForms' | 'Ontology' | 'LiteratureReview' | 'HowTo' | 'LessonCards' | 'LookUp' | 'QuickAnswer' | 'Telegram' | 'Channels' | 'PhoneDocuments' | 'WidgetStudio' | 'CodeWorkspace' | 'WorkCenter' | 'Hooks' | 'MemoryProvider' | 'BackupServers' | 'FolderHelper' | 'SandboxBackend' | 'SshHosts' | 'LocalApi' | 'LearningMemory' | 'KnowledgeLibrary' | 'FilesFolders' | 'DocumentsData' | 'ConnectionsAutomation' | 'PowerHub' | 'Learn' | 'AndroidAgentMode' | 'SyncConflict' | 'UsageDetails' | 'VisualNovel' | 'HypothesisLab' | 'ModelCompare' | 'ExamMaterials' | 'MarketResearchStarter' | 'AnalysisTools';
interface Destination { title: string; route: keyof RootStackParamList | RegisteredRoute; params?: object; icon: string; keywords: string }

/** Screens and settings pages, with the words people use for them. */
const DESTINATIONS: Destination[] = [
  { title: 'Learn a language', route: 'Language', icon: 'book', keywords: 'lessons spanish french german course board words vocabulary' },
  { title: 'Practice call (language)', route: 'Call', icon: 'phone', keywords: 'speak talk conversation language practice call' },
  { title: 'Word book', route: 'WordBook', icon: 'bookmark', keywords: 'saved words vocabulary language' },
  { title: 'Skills', route: 'Skills', icon: 'zap', keywords: 'skill skill.md claude agent instructions slash command import' },
  { title: 'Daily briefing', route: 'DailyBrief', icon: 'sun', keywords: 'news podcast headlines topics avoid sports' },
  { title: 'Recorder', route: 'Recorder', icon: 'mic', keywords: 'record meeting transcript speakers audio' },
  { title: 'Appearance & AI style', route: 'Appearance', icon: 'sliders', keywords: 'theme dark mode light font text size color accent chat layout bubbles bottom bar tabs answer length tone' },
  { title: 'Storage', route: 'StorageSettings', icon: 'hard-drive', keywords: 'space delete files cache free models disk' },
  { title: 'Sync conflicts', route: 'SyncConflict', icon: 'git-merge', keywords: 'sync conflicts keep both duplicate merge forked copy versions two devices nearby backup resolve conflict storage compare diff conflict resolution mini app side by side keep local keep remote defer restore dismiss receipt' },
  { title: 'Learning & memory', route: 'LearningMemory', icon: 'book-open', keywords: 'learning memory history teach the ai what the assistant learned hub' },
  { title: 'Knowledge & library', route: 'KnowledgeLibrary', icon: 'book-open', keywords: 'knowledge base offline library books wikipedia hub' },
  { title: 'Knowledge base', route: 'KnowledgeLibrary', params: { tab: 'knowledge' }, icon: 'book-open', keywords: 'documents pdf notes ask my files practice questions' },
  { title: 'Offline library', route: 'KnowledgeLibrary', params: { tab: 'library' }, icon: 'book-open', keywords: 'wikipedia zim kiwix books packs offline reference emergency knowledge download' },
  { title: 'Files & folders', route: 'FilesFolders', icon: 'folder', keywords: 'files helper folder helper files and folders hub' },
  { title: 'Folder helper', route: 'FilesFolders', params: { tab: 'folders' }, icon: 'folder', keywords: 'folder files organize organise tidy clean up sort downloads desktop ask about my files computer documents duplicates move' },
  { title: 'Folder helper workspace', route: 'FolderHelper', icon: 'folder', keywords: 'folder helper workspace files organize clean up sort desktop' },
  { title: 'Teach sessions list', route: 'TeachList', icon: 'book', keywords: 'teach ai sessions list training subjects' },
  { title: 'Learning history', route: 'Learning', icon: 'book-open', keywords: 'learning history progress teach training' },
  { title: 'Knowledge workspace', route: 'Knowledge', icon: 'book-open', keywords: 'knowledge base documents wiki study' },
  { title: 'Offline library files', route: 'OfflineLibrary', icon: 'book-open', keywords: 'offline library wikipedia zim files download reference' },
  { title: 'Documents & data', route: 'DocumentsData', icon: 'file-text', keywords: 'documents document editor write edit word powerpoint slides pptx presentation deck csv spreadsheet versions presentations pdf form fill database sqlite tables query browser workspace hub' },
  { title: 'Documents workspace', route: 'DocumentsWorkspace', icon: 'file-text', keywords: 'documents workspace editor previews forms slides csv pdf' },
  { title: 'Backup servers (full screen)', route: 'BackupServers', icon: 'server', keywords: 'backup servers remote failover sync storage' },
  { title: 'Connections & automation', route: 'ConnectionsAutomation', icon: 'plug', keywords: 'connections automation mcp servers apis hooks free key oauth local hub' },
  { title: 'Studio & team hub', route: 'PowerHub', icon: 'layers', keywords: 'studio team hub live artifacts documents sheets slides dashboards memory hub shared spaces roles invitations comments activity' },
  { title: 'Learn', route: 'Learn', icon: 'book', keywords: 'learn hub study planner exam prep tutor practice languages travel phrases courses' },
  { title: 'Android agent mode', route: 'AndroidAgentMode', icon: 'smartphone', keywords: 'android agent mode background job progress checkpoint stop resume doze notification handoff' },
  { title: 'Show AI usage details', route: 'UsageDetails', icon: 'eye', keywords: 'usage details tokens speed tok/s reply time backend gpu npu probes context diagnostics performance show generation details' },
  { title: 'Story lessons', route: 'VisualNovel', icon: 'book-open', keywords: 'story lessons visual novel learning mode jake maya professor owl shelly tutor practice questions review' },
  { title: 'Statistics and Hypothesis Lab', route: 'HypothesisLab', icon: 'trending-up', keywords: 'statistics stats regression ols linear multivariate scatter correlation anova data analysis csv xlsx excel predict forecast residual outlier cross validation confidence interval hypothesis lab market research backtest walk-forward paper trading macro valuation prediction baseline python code public data research protocol' },
  { title: 'Compare models', route: 'ModelCompare', icon: 'columns', keywords: 'compare models side by side local model speed ram compatibility check manual fixtures' },
  { title: 'Exam materials', route: 'ExamMaterials', icon: 'file-text', keywords: 'exam materials study sources openstax ocw libretexts public domain open license citations practice planner cpa prep' },
  { title: 'Market Research starter', route: 'MarketResearchStarter', icon: 'trending-up', keywords: 'market research starter project template hide restore research protocol hypothesis lab' },
  { title: 'Security & PIN', route: 'SecuritySettings', icon: 'lock', keywords: 'pin lock password protect biometric fingerprint private' },
  { title: 'Text generation settings', route: 'ModelSettings', icon: 'cpu', keywords: 'threads gpu cpu context temperature speed backend vulkan opencl npu flash attention warm up' },
  { title: 'Remote servers', route: 'RemoteServers', icon: 'server', keywords: 'ollama lm studio openai api key server network' },
  { title: 'Device info', route: 'DeviceInfo', icon: 'smartphone', keywords: 'ram memory phone specs hardware battery' },
  { title: 'Downloads', route: 'DownloadManager', icon: 'download', keywords: 'download progress models queue' },
  { title: 'My models', route: 'MyModels', icon: 'layers', keywords: 'downloaded models speed test delete' },
  { title: 'Models hub', route: 'ModelHub', icon: 'box', keywords: 'models download model use ollama install switch local remote providers backup servers performance find model manage' },
  { title: 'Image gallery', route: 'Gallery', icon: 'image', keywords: 'pictures generated images photos' },
  { title: 'Maps', route: 'Maps', icon: 'map', keywords: 'offline map places navigation' },
  { title: 'Read aloud', route: 'ReadAloud', icon: 'volume-2', keywords: 'text to speech tts read document pdf speak voice listen' },
  { title: 'Music studio', route: 'MusicStudio', icon: 'music', keywords: 'compose instrumental background music tune' },
  { title: 'Compass', route: 'Compass', icon: 'compass', keywords: 'direction north sensor' },
  { title: 'Emergency mode', route: 'Emergency', icon: 'alert-triangle', keywords: 'sos survival first aid help flashlight' },
  { title: 'Offline feed', route: 'OfflineFeed', icon: 'rss', keywords: 'feed posts channels generated offline fiction model' },
  { title: 'Code workspace', route: 'CodeWorkspace', icon: 'code', keywords: 'coding rules memory project dependencies approve lockfile code editor sandbox javascript playground terminal how to github guide steps commands push pull build apk publish site' },
  { title: 'Learning path', route: 'LearningPath', icon: 'map', keywords: 'learning path goal weeks plan checkpoints prerequisites study' },
  { title: 'Resume tools', route: 'ResumeTools', icon: 'file-text', keywords: 'resume cv review keywords job posting about me' },
  { title: 'Survival manual', route: 'SurvivalManual', icon: 'life-buoy', keywords: 'first aid water shelter fire guide' },
  { title: 'Phrase trainer', route: 'Phrases', icon: 'globe', keywords: 'travel phrases translate' },
  { title: 'Ask a document', route: 'AskDocument', icon: 'file-text', keywords: 'pdf file question answer long document read summarise summarize contract report ask' },
  { title: 'Long run', route: 'LongRun', icon: 'layers', keywords: 'batch many documents laws cases court summarise summarize simplify overnight unattended long job background plain english' },
  { title: 'Trip kit', route: 'Trip', icon: 'briefcase', keywords: 'travel trip holiday vacation packing list phrases abroad language money' },
  { title: 'Storm watch', route: 'StormWatch', icon: 'cloud-lightning', keywords: 'storm weather barometer pressure falling rain wind forecast hiking camping' },
  { title: 'Time capsule', route: 'TimeCapsule', icon: 'archive', keywords: 'letter future self seal open year later memory message to myself' },
  { title: 'Formula helper', route: 'Formula', icon: 'percent', keywords: 'spreadsheet excel sheets formula sum sumif average vlookup cells columns' },
  { title: 'Analysis tools', route: 'AnalysisTools', icon: 'bar-chart-2', keywords: 'science biology chemistry physics astronomy earth science geology meteorology maths periodic table element molar mass moles ph dilution half-life ohms law kinematics population growth escape velocity orbital period dew point wind chill earthquake energy unit converter equation solver quadratic percentage fraction geometry area volume dates loan mortgage interest t-test sample size sensitivity tornado decision tree payoff delphi npv irr critical path cpm pert queuing queue eoq inventory linear programming simulation monte carlo a/b test forecast time series clustering classification chi-square regression econometrics difference in differences instrumental variables' },
  { title: 'Ask my notes', route: 'AskNotes', icon: 'search', keywords: 'my notes journal chats recordings remember what did i say decide search memory personal wiki' },
  { title: 'Photo editor', route: 'PhotoEditor', icon: 'edit-3', keywords: 'edit photo picture retouch erase remove object inpaint repaint change part crop rotate filter caption draw drawing canvas sketch paint fill bucket layers emoji sticker brush colour color' },
  { title: 'Photo studio', route: 'PhotoStudio', icon: 'camera', keywords: 'photo picture camera narrator describe time machine past future sketch drawing paint image vision look' },
  { title: 'Roundtable', route: 'Roundtable', icon: 'message-circle', keywords: 'debate panel red team critique game master story tutor quiz roles argue discuss roleplay agents talk to each other' },
  { title: 'Teach it back', route: 'TeachBack', icon: 'users', keywords: 'explain teach feynman study learn gaps missed points tutor revise exam' },
  { title: 'Trail', route: 'Trail', icon: 'navigation', keywords: 'track back record walk hike route gps return start lost way back trail journal distance' },
  { title: 'Journal', route: 'Journal', icon: 'edit-3', keywords: 'diary write day mood gratitude reflect notes private week review' },
  { title: 'Currency converter', route: 'Currency', icon: 'dollar-sign', keywords: 'money exchange rate dollars euros convert travel currency' },
  { title: 'AI radio', route: 'Radio', icon: 'radio', keywords: 'radio station music songs poems genre playlist endless dj theme' },
  { title: 'Translator', route: 'Translator', icon: 'repeat', keywords: 'translate translation interpreter interpret conversation language camera sign menu speak' },
  { title: 'Learn a topic', route: 'Topics', icon: 'grid', keywords: 'lessons quiz exercises course study exam prep topic teach me' },
  { title: 'Planner', route: 'Planner', icon: 'calendar', keywords: 'exam dates study schedule day by day plan' },
  { title: 'Multi-step helpers', route: 'Workflows', icon: 'list', keywords: 'helper workflow steps bank statement recipe split bill calculator reply writer' },
  { title: 'Scheduled tasks', route: 'Schedule', icon: 'clock', keywords: 'schedule remind later repeat daily task alarm automatic background messages outgoing incoming overnight while i sleep night coding loop mini app book prototype critic writer editor review finish manuscript novel' },
  { title: 'Atlas agent', route: 'AtlasHub', icon: 'life-buoy', keywords: 'atlas hub maps phrases compass off-grid offline library emergency survival preparedness' },
  { title: 'Sensors', route: 'Sensors', icon: 'cpu', keywords: 'gps pressure light motion accelerometer sensors phone ask model readings question altitude weather' },
  { title: 'Tools', route: 'Tools', icon: 'tool', keywords: 'web search calculator tools enable' },
  { title: 'Task center', route: 'TaskCenter', icon: 'activity', keywords: 'running tasks download jobs status cancel' },
  { title: 'Teach the AI', route: 'LearningMemory', params: { tab: 'teach' }, icon: 'book', keywords: 'learning teach expert training subject' },
  { title: 'Learning reliability', route: 'LearningReliability', icon: 'check-circle', keywords: 'mistakes evidence knowledge graph reviews accuracy' },
  { title: 'Artifacts', route: 'Artifacts', icon: 'folder', keywords: 'files documents export word markdown csv generated artifact' },
  { title: 'Backup and restore', route: 'Backup', icon: 'save', keywords: 'backup restore data transfer cloud scheduled encrypted password history import' },
  { title: 'About Atlantis', route: 'About', icon: 'info', keywords: 'version build licence update release' },
  { title: 'Voice lab', route: 'VoiceLab', icon: 'mic', keywords: 'voice clone sample recording reference speaker neural expressive tts' },
  { title: 'Voice call settings', route: 'CallSetup', icon: 'phone', keywords: 'hands free call video camera microphone speech recognition interruption' },
  { title: 'AI background settings', route: 'BackgroundSettings', icon: 'activity', keywords: 'background model tasks download battery power performance routing' },
  { title: 'Shelly access', route: 'AssistantAccess', icon: 'shield', keywords: 'permissions files notifications calendar contacts storage folder documents where saved shelly assistant' },
  { title: 'Self check', route: 'SelfCheck', icon: 'check-circle', keywords: 'diagnostics troubleshoot test errors status model download problem' },
  { title: 'Drug reference', route: 'DrugReference', icon: 'heart', keywords: 'medicine medication drug label fda pharmacy prescribing' },
  { title: 'CPA exam preparation', route: 'CpaPrep', icon: 'book-open', keywords: 'accounting cpa exam regulation tax far reg tcp aud practice' },
  { title: 'Rubric and marking', route: 'Rubric', icon: 'check-square', keywords: 'grade essay marking feedback assignment assessment' },
  { title: 'Saved pins', route: 'Pins', icon: 'bookmark', keywords: 'pin bookmark save answer collection favourite' },
  { title: 'AI learning history', route: 'LearningMemory', params: { tab: 'history' }, icon: 'book', keywords: 'teach learning training history reports evidence past sessions' },
  { title: 'Noise meter', route: 'NoiseMeter', icon: 'volume-2', keywords: 'sound decibel noise loudness microphone' },
  { title: 'Metal detector', route: 'MetalDetector', icon: 'compass', keywords: 'magnet magnetic field magnetometer metal sensor' },
  { title: 'Pedometer', route: 'Pedometer', icon: 'activity', keywords: 'steps walking step count exercise fitness sensor' },
  { title: 'Stitching and knitting', route: 'FieldGuides', icon: 'scissors', keywords: 'sew sewing stitch knit knitting purl bind off craft guide' },
  { title: 'Field calculators', route: 'FieldCalc', icon: 'sun', keywords: 'solar panel watts sizing radio line of sight fresnel calculator' },
  { title: 'Job applications', route: 'Jobs', icon: 'briefcase', keywords: 'job jobs apply application posting role company research cover letter follow up interview hiring tracker career' },
  { title: 'Mock interview', route: 'Roundtable', params: { formatId: 'mock-interview' }, icon: 'users', keywords: 'interview practice prep questions hiring manager hr ceo behavioral job' },
  { title: 'Resume roast', route: 'Roundtable', params: { formatId: 'resume-roast' }, icon: 'users', keywords: 'resume cv roast critique review improve edit ats recruiter hiring manager' },
  { title: 'Salary talk', route: 'Roundtable', params: { formatId: 'salary-talk' }, icon: 'users', keywords: 'salary negotiation offer pay raise compensation practice recruiter' },
  { title: 'Business team', route: 'Roundtable', params: { formatId: 'business-team' }, icon: 'users', keywords: 'business ceo cfo marketing compliance sales startup advice board strategy' },
  { title: 'App planning room', route: 'Roundtable', params: { formatId: 'app-planning' }, icon: 'users', keywords: 'app plan product manager design engineer spec feature mvp build' },
  { title: 'Idea stress test', route: 'Roundtable', params: { formatId: 'idea-stress' }, icon: 'users', keywords: 'idea test investor customer competitor critique validate pitch' },
  { title: 'Code review panel', route: 'Roundtable', params: { formatId: 'code-review' }, icon: 'users', keywords: 'code review security performance readability pull request diff' },
  { title: 'Peer review', route: 'Roundtable', params: { formatId: 'peer-review' }, icon: 'users', keywords: 'paper peer review methods literature essay thesis research academic' },
  { title: 'Class from a document', route: 'Roundtable', params: { formatId: 'class' }, icon: 'users', keywords: 'class lesson teacher classmate quiz document learn study' },
  { title: 'Letters and notes', route: 'MyPractice', params: { tab: 'letters' }, icon: 'mail', keywords: 'letter note stationery paper card thank you write' },
  { title: 'Templates to fill in', route: 'MyPractice', params: { tab: 'templates' }, icon: 'file-text', keywords: 'template book outline chapter story social media calendar proposal statement of work business plan sop checklist' },
  { title: 'My practice', route: 'MyPractice', icon: 'clipboard', keywords: 'clients consulting bookkeeping tax business practice deadlines invoice billable hours time tracking engagement letter proposal intake pricing rates setup ein ptin leads' },
  { title: 'Sales outreach', route: 'Outreach', icon: 'send', keywords: 'sales outreach prospects cold email follow up pipeline leads approve draft mail opt out business' },
  { title: 'Coding rules', route: 'CodingRules', icon: 'list', keywords: 'coding rules instructions code project style' },
  { title: 'Code sandbox', route: 'CodeSandbox', icon: 'terminal', keywords: 'code sandbox run javascript typescript python playground test' },
  { title: 'Presentations', route: 'Presentations', icon: 'monitor', keywords: 'slides presentation deck powerpoint pptx pdf export' },
  { title: 'Canvas widget', route: 'CanvasWidget', icon: 'layers', keywords: 'widget canvas design shapes home screen' },
  { title: 'PDF forms', route: 'PdfForms', icon: 'file-text', keywords: 'pdf forms fill fields fillable document' },
  { title: 'MCP servers', route: 'McpServers', icon: 'server', keywords: 'mcp model context protocol servers tools connect external' },
  { title: 'Help', route: 'Help', icon: 'help-circle', keywords: 'help how to guide tips support' },
  { title: 'Documents', route: 'PhoneDocuments', icon: 'file', keywords: 'documents files pdf forms ask a document project files knowledge base artifacts' },
  { title: 'Quick answer', route: 'QuickAnswer', icon: 'zap', keywords: 'quick answer what is who is how do i google search web fast short sources cite facts look up question' },
  { title: 'Look up a picture', route: 'LookUp', icon: 'crop', keywords: 'circle to search screenshot photo picture select copy text ocr lens identify what is this' },
  { title: 'Watchers', route: 'Watchers', icon: 'eye', keywords: 'watch monitor page changes github repo youtube channel earnings competitor news alerts' },
  { title: 'Game sheets and dice', route: 'GameSheets', icon: 'hexagon', keywords: 'dnd dungeons dragons tabletop rpg character sheet dice roll game master gm text adventure' },
  { title: 'Widgets', route: 'WidgetStudio', icon: 'layers', keywords: 'widget designer canvas make build kwgt home screen design layers shapes colors background progress ring weather battery clock tap action launcher uv playlist shuffle news starter music notifications tasker' },
  { title: 'People, projects and places', route: 'Ontology', icon: 'share-2', keywords: 'ontology map graph entities people projects places links relationships knowledge' },
  { title: 'People', route: 'People', icon: 'users', keywords: 'crm contacts keep in touch friends follow up birthday reminders relationships' },
  { title: 'Literature review', route: 'LiteratureReview', icon: 'book', keywords: 'papers literature review research citations sources compare table academic' },
  { title: 'Telegram', route: 'Telegram', icon: 'send', keywords: 'telegram phone message remote approve approvals whatsapp signal bot chat from phone away' },
  { title: 'Chat channels', route: 'Channels', icon: 'message-square', keywords: 'discord slack whatsapp signal channels bridge bot message from phone away' },
  { title: 'Hooks', route: 'Hooks', icon: 'anchor', keywords: 'hooks pre_tool_call post_tool_call session_start session_end shell command lifecycle hermes' },
  { title: 'Memory provider', route: 'MemoryProvider', icon: 'cloud', keywords: 'memory mem0 supermemory custom provider external facts recall remember api key' },
  { title: 'Failover servers and API keys', route: 'ModelHub', params: { tab: 'backup' }, icon: 'repeat', keywords: 'backup fallback provider servers key pool rotate api keys remote rotation' },
  { title: 'Code sandbox', route: 'SandboxBackend', icon: 'box', keywords: 'sandbox docker ssh run_code backend container code python javascript' },
  { title: 'SSH hosts', route: 'SshHosts', icon: 'terminal', keywords: 'ssh sftp remote host server password key openssh transfer upload download' },
  { title: 'Local API', route: 'LocalApi', icon: 'terminal', keywords: 'local api server openai compatible acp token 127.0.0.1 other programs windows' },
  { title: 'Work center', route: 'WorkCenter', icon: 'activity', keywords: 'work center jobs tasks running waiting blocked approval failed done paused retry stop resume progress checkpoints artifacts outputs capabilities permissions model suitability offline drafts' },
  { title: 'GitHub', route: 'GitHub', icon: 'github', keywords: 'github repo issues pull requests code git' },
  { title: 'Browser', route: 'Browser', icon: 'globe', keywords: 'browser website sign in log in web page agent' },
  { title: 'Teams', route: 'Teams', icon: 'users', keywords: 'team agents roles group several agents work together' },
  { title: 'Approvals', route: 'Approvals', icon: 'check-square', keywords: 'approve allow pending actions permission ask first' },
  { title: 'About you', route: 'AboutYou', icon: 'user', keywords: 'about me profile preferences personal details memory' },
  { title: 'Agent activity', route: 'AgentActivity', icon: 'activity', keywords: 'agent log what did it do actions history' },
  { title: 'Tool audit', route: 'ToolAudit', icon: 'list', keywords: 'tools used audit log calls history' },
  { title: 'Home', route: 'Main', params: { screen: 'HomeTab' }, icon: 'home', keywords: 'home start overview quick starts' },
  { title: 'Chats', route: 'Main', params: { screen: 'ChatsTab' }, icon: 'message-circle', keywords: 'all chats conversations history list' },
  { title: 'Workspace', route: 'Main', params: { screen: 'ProjectsTab' }, icon: 'folder', keywords: 'workspace projects agents study' },
  { title: 'Models', route: 'Main', params: { screen: 'ModelsTab' }, icon: 'cpu', keywords: 'models download import manage' },
  { title: 'Settings', route: 'Main', params: { screen: 'SettingsTab' }, icon: 'settings', keywords: 'settings preferences options heat guard low battery' },
  { title: 'Download a model', route: 'ModelDownload', icon: 'download', keywords: 'first model download recommended get started' },
  { title: 'Trip phrase planner', route: 'VacationBasics', icon: 'map-pin', keywords: 'trip vacation holiday phrases plan travel language basics' },
  { title: 'Music score editor', route: 'ScoreEditor', icon: 'music', keywords: 'sheet music score notes edit compose notation' },
  { title: 'Crossword', route: 'Crossword', icon: 'grid', keywords: 'crossword puzzle game words' },
  { title: 'Word search', route: 'WordSearch', icon: 'search', keywords: 'word search puzzle game' },
];

/** The screens the search can open, for the AI that picks one (askWhere.ts). */
export const listDestinations = (target: BuildTarget = currentTarget()): Array<{ title: string; route: string; params?: object; icon: string; keywords: string }> => shownOnly(DESTINATIONS, (d) => d.route, target);

const TAB_ROUTES = new Set(['HomeTab', 'ChatsTab', 'ProjectsTab', 'ModelsTab', 'SettingsTab', 'BriefTab']);

/** Where a page lives: a tab is opened through Main, a screen by its own name. */
function pageOf(route: string): { title: string; route: string; params?: object } | null {
  if (TAB_ROUTES.has(route)) {
    const d = DESTINATIONS.find((x) => x.route === 'Main' && (x.params as { screen?: string })?.screen === route);
    return { title: d?.title ?? (route === 'BriefTab' ? 'Daily briefing' : route), route: 'Main', params: { screen: route } };
  }
  const d = DESTINATIONS.find((x) => x.route === route && !x.params);
  return d ? { title: d.title, route: d.route } : null;
}

/**
 * Single settings (a switch, a slider, a choice) on pages the search can open. Settings that sit on a page needing
 * an item (one agent, one project) are left out: there is no one page to open.
 */
export const listSettings = (target: BuildTarget = currentTarget()): Array<{ label: string; route: string; params?: object; page: string }> =>
  shownOnly([...SETTINGS_INDEX], (s) => s.route, target).flatMap((s) => {
    const page = pageOf(s.route);
    return page ? [{ label: s.label, route: page.route, params: page.params, page: page.title }] : [];
  });

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');

/** 3 = starts with the query, 2 = contains it, 1 = a word of the query is found; 0 = not a match. */
function rank(text: string, q: string, words: string[]): number {
  const t = norm(text);
  if (t.startsWith(q)) return 3;
  if (t.includes(q)) return 2;
  return words.length > 1 && words.every((w) => t.includes(w)) ? 1 : 0;
}

export interface SearchData {
  conversations: { id: string; title: string; messages: { role: string; content: string; isSystemInfo?: boolean }[]; pinVerifier?: string; protectedBlob?: unknown; projectId?: string; isPrivate?: boolean; updatedAt?: string }[];
  projects: { id: string; name: string; description: string; course?: string; pinVerifier?: string; protectedBlob?: unknown }[];
  models: { id: string; name: string }[];
  /** Agents and tools are optional so older callers keep working. Hidden agents are never searched. */
  agents?: { id: string; name: string; description: string; hidden?: boolean }[];
  tools?: { id: string; displayName: string; description: string }[];
}

const snippet = (text: string, q: string) => {
  const at = norm(text).indexOf(q);
  const from = Math.max(0, at - 30);
  return `${from > 0 ? '...' : ''}${text.slice(from, from + 90).replace(/\s+/g, ' ').trim()}`;
};

/** A project hit. A protected project can be found by its name only: its description and contents are never matched or shown. */
function projectHit(p: SearchData['projects'][number], q: string, words: string[]): SearchHit | null {
  if (p.course === 'language') return null;
  const locked = !!(p.pinVerifier || p.protectedBlob);
  const score = locked ? rank(p.name, q, words) * 3 : Math.max(rank(p.name, q, words) * 3, rank(p.description, q, words));
  if (!score) return null;
  return { kind: 'project', id: p.id, title: p.name, detail: locked ? undefined : p.description || undefined, route: 'ProjectDetail', params: { projectId: p.id }, icon: 'folder', score };
}

/** A chat filed under a locked project is private even when the chat itself has no PIN. */
export function canSearchChat(c: SearchData['conversations'][number], projects: SearchData['projects']): boolean {
  if (c.pinVerifier || c.protectedBlob || c.isPrivate) return false;
  if (!c.projectId) return true;
  const p = projects.find(project => project.id === c.projectId);
  return !!p && canSearchProject(p);
}

/** Locked projects and the hidden language course are never searched, by name or by their documents. */
export function canSearchProject(p: SearchData['projects'][number]): boolean {
  return !p.pinVerifier && !p.protectedBlob && p.course !== 'language';
}

/** Agents and tools the person has. Hidden agents are never listed. */
function agentHits(agents: NonNullable<SearchData['agents']>, q: string, words: string[]): SearchHit[] {
  return agents.filter(a => !a.hidden).flatMap(a => {
    const score = Math.max(rank(a.name, q, words) * 3, rank(a.description, q, words));
    return score ? [{ kind: 'agent' as const, id: a.id, title: a.name, detail: a.description || undefined, route: 'AgentEdit', params: { agentId: a.id }, icon: 'user', score }] : [];
  });
}
function toolHits(tools: NonNullable<SearchData['tools']>, q: string, words: string[]): SearchHit[] {
  return tools.flatMap(t => {
    const score = Math.max(rank(t.displayName, q, words) * 3, rank(t.description, q, words));
    return score ? [{ kind: 'tool' as const, id: t.id, title: t.displayName, detail: t.description, route: 'Tools', icon: 'tool', score }] : [];
  });
}

function settingHits(q: string, words: string[]): SearchHit[] {
  return listSettings().flatMap((st) => {
    const score = rank(st.label, q, words) * 3;
    return score ? [{ kind: 'setting' as const, id: `${st.route}:${JSON.stringify(st.params ?? {})}:${st.label}`, title: st.label, detail: `In ${st.page}`, route: st.route, params: st.params, icon: 'sliders', score }] : [];
  });
}

/** Chats by title or by what was said. Opening one carries the words, so the chat jumps to the first message that says them. */
function chatHits(raw: string, data: SearchData): SearchHit[] {
  const q = norm(raw);
  const words = q.split(/\s+/).filter(Boolean);
  return data.conversations.flatMap((c) => {
    if (!canSearchChat(c, data.projects)) return [];
    const byTitle = rank(c.title, q, words);
    const said = c.messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.isSystemInfo && norm(m.content).includes(q));
    if (!byTitle && !said.length) return [];
    const count = said.length > 1 ? `${said.length} matches. ` : '';
    const detail = said.length ? `${count}${snippet(said[0].content, q)}` : undefined;
    const params = said.length ? { conversationId: c.id, find: raw } : { conversationId: c.id };
    return [{ kind: 'chat' as const, id: c.id, title: c.title || 'Chat', detail, route: 'Chat', params, icon: 'message-circle', score: byTitle ? byTitle * 3 : 1 }];
  });
}

/** The best of each kind. Chats get more room: what was said in them is what people search for most. */
export function topPerKind(hits: SearchHit[], limit = 6): SearchHit[] {
  const seen: Partial<Record<SearchKind, number>> = {};
  return hits.filter((h) => {
    seen[h.kind] = (seen[h.kind] ?? 0) + 1;
    return h.kind === 'document' || (seen[h.kind] as number) <= (h.kind === 'chat' ? limit * 3 : limit);
  });
}

export function searchEverything(query: string, data: SearchData, limit = 6): SearchHit[] {
  const q = norm(query.trim());
  if (q.length < 2) return [];
  const words = q.split(/\s+/).filter(Boolean);
  const hits: SearchHit[] = [];

  for (const d of shownOnly(DESTINATIONS, (x) => x.route)) {
    const score = Math.max(rank(d.title, q, words) * 3, rank(d.keywords, q, words) * 2, words.length > 1 ? 0 : (norm(d.keywords).split(/\s+/).some((k) => k.startsWith(q)) ? 4 : 0));
    if (score) hits.push({ kind: 'screen', id: d.params ? `${d.route}:${JSON.stringify(d.params)}` : d.route, title: d.title, route: d.route, params: d.params, icon: d.icon, score });
  }
  hits.push(...settingHits(q, words), ...chatHits(query.trim(), data));
  for (const p of data.projects) { const hit = projectHit(p, q, words); if (hit) hits.push(hit); }
  for (const m of data.models) {
    const score = rank(m.name, q, words) * 3;
    if (score) hits.push({ kind: 'model', id: m.id, title: m.name, route: 'ModelTest', params: { modelId: m.id }, icon: 'cpu', score });
  }
  hits.push(...agentHits(data.agents ?? [], q, words), ...toolHits(data.tools ?? [], q, words));
  const order: SearchKind[] = ['screen', 'setting', 'chat', 'project', 'model', 'agent', 'tool'];
  return topPerKind(order.flatMap((k) => hits.filter((h) => h.kind === k).sort((a, b) => b.score - a.score)), limit);
}
