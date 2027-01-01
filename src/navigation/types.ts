import { NavigatorScreenParams } from '@react-navigation/native';

/** A file another app shared into Atlas: where it can be read and what it is. */
export interface SharedFile { uri: string; mime: string }

export type RootStackParamList = {
  Onboarding: undefined;
  ModelDownload: undefined;
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
  // Former ChatsStack
  Chat: { conversationId?: string; projectId?: string; privateChat?: boolean; /** Words from the search screen: the chat opens its find bar on them. */ find?: string; /** Text typed in the message box when the chat opens (a quick start). */ starter?: string; /** Tools added to a new chat for that chat only (a guided workflow or an AI tool card). */ scopedTools?: string[] };
  // Former ProjectsStack
  ProjectDetail: { projectId: string };
  ProjectEdit: { projectId?: string; /** A new project goes inside this folder. */ parentId?: string; /** 'business-client' opens the form prefilled as a client folder inside a Business project. */ template?: 'business-client' };
  AgentEdit: { agentId?: string; kind?: 'agent' | 'pal' };
  Learning: { agentId?: string } | undefined;
  TeachList: undefined;
  /** Stage 2 consolidated hubs. Old routes stay so saved links keep working. */
  LearningMemory: { tab?: string } | undefined;
  KnowledgeLibrary: { tab?: string } | undefined;
  FilesFolders: { tab?: string } | undefined;
  DocumentsData: { tab?: string } | undefined;
  ConnectionsAutomation: { tab?: string } | undefined;
  /** Swarm, plugins, channels, coding parity, live artifacts, memory, shared spaces and trust in one hub. */
  PowerHub: { tab?: string } | undefined;
  Learn: { tab?: string } | undefined;
  AndroidAgentMode: undefined;
  SyncConflict: undefined;
  UsageDetails: undefined;
  /** Stage 3 learning and research screens. */
  VisualNovel: undefined;
  HypothesisLab: undefined;
  ModelCompare: undefined;
  ExamMaterials: undefined;
  MarketResearchStarter: undefined;
  /** `job`: a job to open at once (a skill run in steps). */
  Workflows: { job?: string; sharedText?: string; sharedFile?: SharedFile } | undefined;
  Sensors: undefined;
  CallSetup: undefined;
  CpaPrep: undefined;
  CpaExam: { code: 'REG' | 'TCP' | 'FAR' | 'AUD' };
  Knowledge: undefined;
  Emergency: undefined;
  OfflineLibrary: undefined;
  OfflineFeed: undefined;
  WidgetDesigner: undefined;
  /** Combined screens with tabs. Each reuses existing tools; `tab` opens at one of them. */
  WidgetStudio: { tab?: string } | undefined;
  CodeWorkspace: { tab?: string } | undefined;
  DocumentsWorkspace: { tab?: string } | undefined;
  /** One widget on its own screen: an instance already open elsewhere, or a new one of a widget. */
  Widget: { instanceId?: string; widgetId?: string } | undefined;
  Database: undefined;
  People: undefined;
  CodeSandbox: undefined;
  LearningPath: undefined;
  ResumeTools: undefined;
  CodingRules: { projectId?: string } | undefined;
  CodePreview: { language: 'html' | 'css' | 'svg' | 'markdown' | 'text' | 'json'; code: string; title?: string };
  AccountingImport: { companyId: string; accountId: string };
  SurvivalManual: { chapterId?: string } | undefined;
  Phrases: undefined;
  Teams: { agentId?: string; projectId?: string; /** Words sent on from elsewhere, put in the team chat's message box. */ shared?: string } | undefined;
  TeamDetail: { teamId: string; task?: string };
  Translator: { picture?: SharedFile } | undefined;
  Radio: undefined;
  StormWatch: undefined;
  TimeCapsule: undefined;
  Formula: undefined;
  Statistics: undefined;
  AnalysisTools: { method?: string } | undefined;
  AskNotes: undefined;
  TeachBack: { title?: string; source?: string } | undefined;
  Roundtable: { topic?: string; formatId?: string; notes?: string; projectId?: string } | undefined;
  PhotoStudio: undefined;
  PhotoEditor: { imagePath?: string } | undefined;
  Trail: undefined;
  Currency: undefined;
  Journal: undefined;
  Trip: undefined;
  AskDocument: { file?: SharedFile } | undefined;
  LongRun: { /** Text put in the job box when the screen opens (offered from a chat message). */ starter?: string } | undefined;
  Study: { projectId: string; openAt?: number; autoPlay?: boolean };
  Practice: { projectId: string; topic?: string };
  Planner: undefined;
  Rubric: undefined;
  DailyBrief: undefined;
  Compass: undefined;
  Maps: undefined;
  AtlasHub: undefined;
  MyModels: undefined;
  ModelHub: { tab?: 'installed' | 'discover' | 'providers' | 'backup' | 'performance' } | undefined;
  ModelTest: { modelId: string };
  ProjectChats: { projectId: string };
  KnowledgeBase: { projectId: string };
  ProjectDocument: { projectId: string; docId?: number; name?: string; template?: 'research-notebook'; readOnly?:boolean };
  Recorder: undefined;
  Search: undefined;
  PhoneDocuments: undefined;
  /** projectId shows that project's files; '' shows all files. */
  Artifacts: { artifactId?: string; draft?: { title: string; text: string }; projectId?: string } | undefined;
  Share: { text?: string; file?: SharedFile };
  Skills: undefined;
  McpServers: undefined;
  Outreach: { projectId?: string } | undefined;
  Help: undefined;
  Schedule: undefined;
  GitHub: undefined;
  Approvals: undefined;
  AboutYou: undefined;
  Topics: { projectId?: string; topic?: string } | undefined;
  TopicBoard: { courseId: string };
  VacationGame: { language: string; mode: 'match' | 'picture' };
  TopicSquare: { courseId: string; key: string };
  Language: undefined;
  VacationBasics: undefined;
  Lesson: { unitId: string; mode?: 'speed' | 'review' | 'checkpoint' | 'exam'; part?: number; parts?: number; key?: string; level?: number };
  WordSearch: { unitId: string; key?: string };
  Crossword: { unitId: string; key?: string };
  Call: { key?: string; scenarioId?: string } | undefined;
  WordBook: undefined;
  Listening: { kind: 'story' | 'podcast'; at?: number; space?: string; level?: number; index?: number; pieceId?: string };
  RecordingDetail: { id: string };
  DocumentPreview: { filePath: string; fileName: string; fileSize: number; /** The passage an answer quoted; the reader opens at it. */ quote?: string };
  // Former SettingsStack
  ModelSettings: undefined;
  RemoteServers: undefined;
  DeviceInfo: undefined;
  StorageSettings: undefined;
  SecuritySettings: undefined;
  Appearance: undefined;
  Presentations: { slides?: import('../services/presentationTemplates').PresentationSlide[]; name?: string } | undefined;
  MusicStudio: undefined;
  Compose: undefined;
  ScoreEditor: { scorePath?: string; score?: import('../music/types').MusicScore };
  ReadAloud: undefined;
  VoiceLab: undefined;
  QualityChecklist: undefined;
  SelfCheck: undefined;
  DrugReference: undefined;
  Browser: { url?: string } | undefined;
  AgentActivity: undefined;
  LearningReliability: undefined;
  Pins: undefined;
  Backup: undefined;
  Health: undefined;
  AssistantAccess: undefined;
  BackgroundSettings: undefined;
  TaskCenter: { projectId?: string } | undefined;
  BriefingPaper: { createdAt: number };
  NoiseMeter: undefined;
  MetalDetector: undefined;
  Pedometer: undefined;
  FieldGuides: undefined;
  FieldCalc: undefined;
  // Already in RootStack
  DownloadManager: undefined;
  Gallery: { conversationId?: string; imageId?: string } | undefined;
  About: undefined;
  Tools: { conversationId?: string } | undefined;
  ToolAudit: undefined;
};

// Tab navigator — simple, no sub-stacks
export type MainTabParamList = {
  HomeTab: undefined;
  ChatsTab: undefined;
  ProjectsTab: undefined;
  ModelsTab: { initialTab?: 'text' | 'image' | 'voice' | 'transcription'; repairModelId?: string; initialSearchQuery?: string } | undefined;
  SettingsTab: undefined;
  // Optional bottom-bar shortcuts: each opens a full-screen destination.
  EmergencyTab: undefined;
  AgentsTab: undefined;
  ArtifactsTab: undefined;
  ToolsTab: undefined;
  TasksTab: undefined;
  MoreTab: undefined;
  LibraryTab: undefined;
  BriefTab: undefined;
  RecorderTab: undefined;
  LanguageTab: undefined;
  CompassTab: undefined;
  PhrasesTab: undefined;
  SurvivalTab: undefined;
};
