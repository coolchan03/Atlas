/**
 * What every screen connects to: what to ask the assistant about it, the tools that chat gets, and the screens that carry the work on.
 * A test keeps this complete, so a new screen cannot be left on its own: it goes in an area below, or in STAND_ALONE with a reason.
 */
export interface Area {
  /** The words put in the message box when a chat is started from a screen of this area. */
  ask: string;
  tools: string[];
  /** Screens that carry this work on, with the words shown for each. */
  related: Array<[route: string, label: string]>;
}

const area = (routes: string, [ask, tools]: [string, string], related: string): [string[], Area] => [
  routes.split(' '),
  { ask, tools: tools.split(' ').filter(Boolean), related: related.split(', ').map((pair) => { const [route, ...label] = pair.split(':'); return [route, label.join(':')]; }) },
];

export const AREAS: Array<[string[], Area]> = [
  area('Compose Journal ProjectDocument Artifacts QualityChecklist Rubric ReadAloud VoiceLab DocumentPreview PdfForms VisualNovel DocumentsWorkspace DocumentsData FilesFolders FolderHelper PhoneDocuments',
    ['Help me with what I am writing', 'manage_document search_knowledge_base'],
    'Compose:Write something, ReadAloud:Read it aloud, Presentations:Turn it into slides, Teams:Have a team review it'),
  area('Learning LearningPath Lesson TeachBack TeachList Study Practice Planner CpaPrep CpaExam Listening Language Translator Phrases WordBook LearningReliability Topics TopicBoard TopicSquare Crossword WordSearch VacationBasics VacationGame Learn LessonCards ExamMaterials GameSheets Help HowTo',
    ['Help me study this', 'study_helpers study_math manage_document web_search'],
    'Learning:Learn a lesson, Study:Flashcards and quizzes, TeachBack:Teach it back, WordBook:Word book'),
  area('Browser',
    ['Help me use this website or browser page', 'browse_open browse_read browse_click browse_click_text browse_type browse_fill browse_wait browse_scroll browse_back browse_key browse_tabs browse_resume browse_autofill check_page'],
    'Search:Search everything, QuickAnswer:Quick answer, Watchers:Watch a page'),
  area('Knowledge KnowledgeBase AskNotes AskDocument OfflineLibrary OfflineFeed BriefingPaper DailyBrief Search Pins SurvivalManual FieldGuides DrugReference KnowledgeLibrary LearningMemory MemoryProvider Ontology LiteratureReview LookUp QuickAnswer Watchers MemoryCenter',
    ['Help me research this', 'web_search read_url public_data search_knowledge_base library_search'],
    'Search:Search everything, AskNotes:Ask your notes, Statistics:Test it with data, Roundtable:Debate it'),
  area('Statistics AnalysisTools Database FieldCalc Formula Currency CodeSandbox CodePreview CodingRules GitHub HypothesisLab CodeWorkspace SshHosts SandboxBackend',
    ['Help me analyse this', 'analysis test_hypothesis calculator run_code manage_document'],
    'Statistics:Statistics and Hypothesis Lab, AnalysisTools:Analysis tools, CodeSandbox:Run code, Presentations:Present the result'),
  area('MyPractice Outreach AccountingImport Schedule Workflows LongRun Approvals TaskCenter Presentations ResumeTools People Jobs WorkCenter MarketResearchStarter',
    ['Help me with this part of my business', 'manage_document draft_message calendar_events web_search'],
    'MyPractice:Business desk, Outreach:Write to someone, Schedule:Schedule it, Teams:Ask a team'),
  area('PhotoStudio PhotoEditor MusicStudio ScoreEditor Gallery WidgetDesigner Radio TimeCapsule Recorder RecordingDetail CanvasWidget WidgetStudio',
    ['Help me make something', 'make_music find_image manage_document'],
    'PhotoEditor:Edit a picture, PhotoStudio:Photo studio, MusicStudio:Make music, Gallery:Your pictures, Recorder:Record and transcribe'),
  area('Maps Compass Trail Trip StormWatch Emergency Sensors NoiseMeter MetalDetector Pedometer',
    ['Help me with where I am and what I am doing outside', 'list_maps map_places my_location web_search'],
    'Maps:Maps, Trip:Plan a trip, StormWatch:Weather watch, Emergency:Emergency help'),
  area('Call CallSetup', ['Help me prepare for a call', 'draft_message calendar_events'], 'People:People, Recorder:Record it'),
  area('Teams TeamDetail Roundtable ProjectDetail ProjectChats ProjectEdit AgentEdit Skills',
    ['Help me decide who should work on this and how', 'ask_specialist manage_document web_search'],
    'Teams:Teams, Roundtable:Round table, TaskCenter:Work in progress, Skills:Skills'),
  area('PowerHub', ['Help me with this document, memory or team space', 'manage_document search_knowledge_base share_text'], 'Artifacts:Artifacts, DocumentsData:Documents, MemoryCenter:Memory and knowledge, Teams:Teams'),
  area('AtlasHub ModelHub MyModels ModelTest ModelSettings RemoteServers DeviceInfo StorageSettings Appearance Backup AssistantAccess BackgroundSettings SelfCheck AgentActivity Tools ToolAudit DownloadManager AboutYou ModelCompare UsageDetails McpServers Hooks ConnectionsAutomation Channels Telegram LocalApi BackupServers SyncConflict AndroidAgentMode ToolsLibrary ModelManager',
    ['Help me set this up and explain what it does', 'get_device_info get_current_datetime'],
    'Tools:Tools, ModelHub:Get models, DeviceInfo:What this device can run, SelfCheck:Check the app'),
];

/** Screens that are a chat or the way into one, or must not send anything anywhere. */
export const STAND_ALONE: Record<string, string> = {
  Onboarding: 'the first run, before there is a model', ModelDownload: 'downloads the first model', Main: 'the tabs', Chat: 'is the chat',
  Share: 'is where results are sent on from', SecuritySettings: 'holds PINs', About: 'the version and licences',
};

export function areaFor(route: string | undefined): Area | undefined {
  return route ? AREAS.find(([routes]) => routes.includes(route))?.[1] : undefined;
}
