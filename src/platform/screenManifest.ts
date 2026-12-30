/**
 * Checked-in screen capability manifest (audit F22). Every routable screen and tab is declared with the operations it
 * needs. A screen missing from this list is treated as unavailable, so a new screen must declare its needs here
 * instead of inheriting an implicit "works everywhere" default.
 */
import type { OperationId } from './capabilities';

export interface ScreenRequirement {
  /** Operations the screen needs. Any unavailable hides it; any that needs setup marks it partial. */
  operations: OperationId[];
  /** Operations the screen can use but does not need. They are reported in availability notes only. */
  optional?: OperationId[];
  /** Plain note about the screen and its platform limits. */
  note?: string;
}

/** Screens with no platform-only requirement: the core UI works the same on Android, Windows and the web. */
export const CORE_SCREENS: readonly string[] = [
  'About', 'AboutYou', 'AccountingImport', 'AgentActivity', 'AgentEdit', 'AgentsTab',
  'Appearance', 'Approvals', 'Artifacts', 'ArtifactsTab', 'AskDocument', 'AskNotes',
  'AssistantAccess', 'BackgroundSettings', 'BackupServers', 'BriefTab', 'BriefingPaper', 'Channels',
  'Chat', 'ChatsTab', 'CodePreview', 'CodeWorkspace', 'CodingRules', 'ConnectionsAutomation',
  'CompassTab', 'Compose', 'CpaExam', 'CpaPrep', 'Crossword', 'Currency',
  'DailyBrief', 'DeviceInfo', 'DocumentPreview', 'DocumentsData', 'DocumentsWorkspace', 'DownloadManager', 'DrugReference',
  'EmergencyTab', 'ExamMaterials', 'FieldCalc', 'FieldGuides', 'FolderHelper', 'Formula', 'Gallery',
  'FilesFolders', 'GameSheets', 'GitHub', 'Help', 'Home', 'HomeTab', 'HowTo',
  'Jobs', 'Journal', 'Knowledge', 'KnowledgeBase', 'KnowledgeLibrary', 'Language', 'LanguageTab', 'Learn', 'LearningMemory',
  'Learning', 'LearningPath', 'LearningReliability', 'Lesson', 'LessonCards', 'LibraryTab',
  'Listening', 'LiteratureReview', 'LongRun', 'Main', 'Maps',
  'MarketResearchStarter', 'MemoryCenter', 'MemoryProvider', 'ModelCompare', 'ModelDownload', 'ModelHub', 'ModelManager', 'ModelSettings',
  'ModelTest', 'ModelsTab', 'MoreTab', 'MusicStudio', 'MyModels', 'MyPractice',
  'OfflineFeed', 'OfflineLibrary', 'Onboarding', 'Ontology', 'Outreach', 'People', 'PhotoEditor',
  'PhoneDocuments', 'Phrases', 'PhrasesTab', 'Pins', 'Planner', 'Practice',
  'Presentations', 'ProjectChats', 'ProjectDetail', 'ProjectDocument', 'ProjectEdit', 'ProjectsTab',
  'QualityChecklist', 'QuickAnswer', 'Radio', 'RecorderTab', 'RecordingDetail', 'RemoteServers',
  'ResumeTools', 'Roundtable', 'Rubric', 'SandboxBackend', 'ScoreEditor', 'Search',
  'SecuritySettings', 'SelfCheck', 'Settings', 'SettingsTab', 'Share', 'Skills',
  'AnalysisTools', 'Statistics', 'StorageSettings', 'Study', 'SurvivalManual', 'SurvivalTab', 'SyncConflict', 'TaskCenter',
  'TasksTab', 'TeachBack', 'TeachList', 'TeamDetail', 'Teams', 'TimeCapsule',
  'ToolAudit', 'Tools', 'ToolsLibrary', 'ToolsTab', 'TopicBoard', 'TopicSquare',
  'Topics', 'Trip', 'VacationBasics', 'VacationGame', 'Watchers', 'Widget',
  'UsageDetails', 'VisualNovel', 'WordBook', 'WordSearch', 'WorkCenter', 'Workflows',
];

const CORE: ScreenRequirement = Object.freeze({ operations: [] });

/** Screens whose availability depends on one or more registered operations. */
const SPECIAL: Record<string, ScreenRequirement> = {
  AndroidAgentMode: {
    operations: ['android-agent-mode'], optional: ['background-tasks'],
    note: 'Android Agent Mode runs only in the Android app. It keeps saved jobs and checkpoints on the phone; starting or resuming a job also needs a text model.',
  },
  Hooks: { operations: ['shell'], note: 'Hooks run commands, so they exist only in the Windows app.' },
  AtlasHub: { operations: ['offline-emergency'] },
  Backup: { operations: [], optional: ['nearby-sync'], note: 'Local backups work everywhere; nearby device sync needs Android or the Windows app.' },
  Browser: { operations: ['browser-webview'] },
  Call: { operations: ['microphone', 'speech-to-text'] },
  CallSetup: { operations: ['microphone'] },
  CanvasWidget: { operations: ['home-widgets'], note: 'Canvas widgets are placed on the Android home screen. In-app widget design lives in Widget Studio on every build.' },
  CodeSandbox: {
    operations: [], optional: ['documents-picker', 'clipboard'],
    note: 'JavaScript runs on every build. Python and TypeScript need their downloaded engine in the sandbox; import and save need files and local storage.',
  },
  Compass: { operations: ['compass'] },
  Database: { operations: ['database'] },
  Emergency: { operations: ['offline-emergency'] },
  HypothesisLab: {
    operations: [], optional: ['documents-picker', 'file-save'],
    note: 'CSV analysis works offline on every build. File import needs the document picker, and scheduled paper tests use Windows Task Scheduler in the Windows app.',
  },
  LocalApi: { operations: [], optional: ['desktop-local-api'], note: 'The local API server only runs in the Windows app; this screen explains that on other builds.' },
  LookUp: { operations: ['camera'], optional: ['ocr-engine'] },
  McpServers: {
    operations: [], optional: ['desktop-tools'],
    note: 'Web (HTTP) MCP servers work on every build. Local command servers need the Windows app, and each server may need its own token or sign-in.',
  },
  MetalDetector: { operations: ['magnetometer'] },
  NoiseMeter: { operations: ['microphone'] },
  PdfForms: { operations: ['binary-file-write'] },
  Pedometer: { operations: ['pedometer'] },
  PhotoStudio: { operations: ['camera'] },
  ReadAloud: { operations: ['text-to-speech'] },
  Recorder: { operations: ['microphone', 'speech-to-text'] },
  Schedule: { operations: ['background-tasks'] },
  Sensors: { operations: ['location', 'motion-sensors'] },
  SshHosts: { operations: [], optional: ['desktop-tools'], note: 'The SSH hosts screen opens everywhere and explains its limits; saving hosts, running commands and SFTP need OpenSSH in the Windows app.' },
  StormWatch: { operations: ['barometer'] },
  Telegram: { operations: ['telegram-bridge'] },
  Trail: { operations: ['location', 'background-tasks', 'motion-sensors'] },
  Translator: { operations: [], optional: ['camera', 'speech-to-text'], note: 'Text translation works everywhere; camera and speech input need the listed operations.' },
  VoiceLab: {
    operations: ['voice-clone'],
    note: 'Android uses the local cloning voice. Windows uses the desktop Voicebox server and needs it set up first.',
  },
  WidgetDesigner: { operations: ['widget-designer'] },
  WidgetStudio: {
    operations: ['in-app-widgets'], optional: ['home-widgets'],
    note: 'The in-app widget studio works on every build. Placing widgets on the home screen needs Android; Windows and the web can design and preview widgets in the app.',
  },
};

/** Every declared screen: core screens plus the capability-limited ones. */
export const SCREEN_MANIFEST: Record<string, ScreenRequirement> = Object.freeze({
  ...Object.fromEntries([...CORE_SCREENS, ...Object.keys(SPECIAL)].map((screen) => [screen, CORE])),
  ...SPECIAL,
});

/** The requirement for a screen, or undefined when the screen was never declared (fail closed). */
export function screenRequirement(screen: string): ScreenRequirement | undefined {
  return Object.prototype.hasOwnProperty.call(SCREEN_MANIFEST, screen) ? SCREEN_MANIFEST[screen] : undefined;
}

/** Every declared screen name, for coverage checks in tests. */
export function declaredScreenNames(): string[] {
  return Object.keys(SCREEN_MANIFEST);
}
