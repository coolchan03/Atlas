import { NavigatorScreenParams } from '@react-navigation/native';

/** A file another app shared into Atlas: where it can be read and what it is. */
export interface SharedFile { uri: string; mime: string }

export type RootStackParamList = {
  Onboarding: undefined;
  ModelDownload: undefined;
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
  // Former ChatsStack
  Chat: { conversationId?: string; projectId?: string; privateChat?: boolean; /** Text typed in the message box when the chat opens (a quick start). */ starter?: string };
  // Former ProjectsStack
  ProjectDetail: { projectId: string };
  ProjectEdit: { projectId?: string; /** A new project goes inside this folder. */ parentId?: string };
  AgentEdit: { agentId?: string; kind?: 'agent' | 'pal' };
  Learning: { agentId?: string } | undefined;
  TeachList: undefined;
  /** `job`: a job to open at once (a skill run in steps). */
  Workflows: { job?: string } | undefined;
  Sensors: undefined;
  CallSetup: undefined;
  CpaPrep: undefined;
  CpaExam: { code: 'REG' | 'TCP' | 'FAR' | 'AUD' };
  Knowledge: undefined;
  Emergency: undefined;
  OfflineLibrary: undefined;
  SurvivalManual: { chapterId?: string } | undefined;
  Phrases: undefined;
  Translator: { picture?: SharedFile } | undefined;
  Radio: undefined;
  StormWatch: undefined;
  TimeCapsule: undefined;
  Formula: undefined;
  AskNotes: undefined;
  TeachBack: undefined;
  Roundtable: undefined;
  PhotoStudio: undefined;
  Trail: undefined;
  Currency: undefined;
  Journal: undefined;
  Trip: undefined;
  AskDocument: { file?: SharedFile } | undefined;
  Study: { projectId: string; openAt?: number };
  Practice: { projectId: string; topic?: string };
  Planner: undefined;
  Rubric: undefined;
  DailyBrief: undefined;
  Compass: undefined;
  Maps: undefined;
  AtlasHub: undefined;
  MyModels: undefined;
  ModelTest: { modelId: string };
  ProjectChats: { projectId: string };
  ProjectPlan: { projectId: string };
  ReviewerLab: undefined;
  AITools: undefined;
  MyItems: undefined;
  Agent: undefined;
  Privacy: undefined;
  Advisor: undefined;
  ScanPdf: undefined;
  Itinerary: undefined;
  Habits: undefined;
  CodeHelper: undefined;
  OrganizeFiles: undefined;
  Macros: undefined;
  SkillBuilder: undefined;
  Expenses: undefined;
  Finance: undefined;
  AudioEditor: { id?: string } | undefined;
  ReviewCards: undefined;
  Situation: undefined;
  CasualTalk: undefined;
  WordCam: undefined;
  KnowledgeBase: { projectId: string };
  ProjectDocument: { projectId: string; docId?: number; name?: string };
  Recorder: undefined;
  Search: undefined;
  Share: { text?: string; file?: SharedFile };
  Skills: undefined;
  Schedule: undefined;
  Topics: { projectId?: string; topic?: string } | undefined;
  TopicBoard: { courseId: string };
  TopicSquare: { courseId: string; key: string };
  Language: undefined;
  Lesson: { unitId: string; mode?: 'speed' | 'review' | 'checkpoint' | 'exam'; part?: number; parts?: number; key?: string; level?: number };
  WordSearch: { unitId: string; key?: string };
  Crossword: { unitId: string; key?: string };
  Call: { key?: string; scenarioId?: string } | undefined;
  WordBook: undefined;
  Listening: { kind: 'story' | 'podcast'; at?: number; space?: string; level?: number; index?: number; pieceId?: string };
  RecordingDetail: { id: string };
  DocumentPreview: { filePath: string; fileName: string; fileSize: number };
  // Former SettingsStack
  ModelSettings: undefined;
  RemoteServers: undefined;
  DeviceInfo: undefined;
  StorageSettings: undefined;
  SecuritySettings: undefined;
  Appearance: undefined;
  Presentations: { slides?: import('../services/presentationTemplates').PresentationSlide[]; name?: string } | undefined;
  MusicStudio: undefined;
  ScoreEditor: { scorePath?: string; score?: import('../music/types').MusicScore };
  ReadAloud: undefined;
  VoiceLab: undefined;
  SelfCheck: undefined;
  DrugReference: undefined;
  LearningReliability: undefined;
  Pins: undefined;
  Backup: undefined;
  AssistantAccess: undefined;
  BackgroundSettings: undefined;
  TaskCenter: undefined;
  BriefingPaper: { createdAt: number };
  NoiseMeter: undefined;
  MetalDetector: undefined;
  Pedometer: undefined;
  // Already in RootStack
  DownloadManager: undefined;
  Gallery: { conversationId?: string } | undefined;
  About: undefined;
  Tools: { conversationId?: string } | undefined;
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
  LibraryTab: undefined;
  BriefTab: undefined;
  RecorderTab: undefined;
  LanguageTab: undefined;
  CompassTab: undefined;
  PhrasesTab: undefined;
  SurvivalTab: undefined;
};
