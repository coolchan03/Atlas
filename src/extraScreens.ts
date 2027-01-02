/**
 * Screens added in the December 2026 feature round. They are registered here (navigation/screenRegistry.ts) so the navigator
 * mounts them without each one adding lines to AppNavigator.tsx. Imported once from navigation/index.ts.
 */
import { registerScreen } from './navigation/screenRegistry';
import { WatchersScreen } from './watchers/WatchersScreen';
import { GameSheetsScreen } from './game/GameSheetsScreen';
import { CanvasDesignerScreen } from './widgets/canvas/CanvasDesignerScreen';
import { startCanvasWidget } from './widgets/canvas/canvasSync';
import { PdfFormScreen } from './pdfForms/PdfFormScreen';
import { OntologyScreen } from './ontology/OntologyScreen';
import { LiteratureReviewScreen } from './study/LiteratureReviewScreen';
import { HowToRedirect } from './howto/HowToSection';
import { LessonCardsScreen } from './language/LessonCardsScreen';
import { LookUpScreen } from './lookup/LookUpScreen';
import { QuickAnswerScreen } from './quick/QuickAnswerScreen';
import { FolderHelperScreen } from './folders/FolderHelperScreen';
import { JobsScreen } from './jobs/JobsScreen';
import { PracticeScreen } from './practice/PracticeScreen';
import { TelegramScreen } from './messaging/TelegramScreen';
import { ChannelsScreen } from './messaging/channels/ChannelsScreen';
import { DocumentsHubScreen } from './phone/DocumentsHubScreen';
import { WidgetStudioScreen } from './hub/WidgetStudioScreen';
import { CodeWorkspaceScreen } from './hub/CodeWorkspaceScreen';
import { DocumentsWorkspaceScreen } from './hub/DocumentsWorkspaceScreen';
import { McpServersScreen } from './screens/McpServersScreen';
import { HelpScreen } from './screens/HelpScreen';
import { WorkCenterScreen } from './workcenter/WorkCenterScreen';
import { PowerHubScreen } from './screens/PowerHubScreen';
import { HooksScreen } from './settings/HooksScreen';
import { MemoryProviderScreen } from './settings/MemoryProviderScreen';
import { BackupServersScreen } from './settings/BackupServersScreen';
import { SandboxBackendScreen } from './settings/SandboxBackendScreen';
import { SshHostsScreen } from './settings/SshHostsScreen';
import { LocalApiScreen } from './settings/LocalApiScreen';
import {
  LearningMemoryHubScreen, KnowledgeLibraryHubScreen, FilesFoldersHubScreen, DocumentsDataHubScreen,
  ConnectionsAutomationHubScreen, LearnHubScreen,
} from './hubs';
import { AndroidAgentModeScreen } from './agentMode';
import { SyncConflictScreen } from './screens/SyncConflictScreen';
import { UsageDetailsScreen } from './settings/UsageDetailsScreen';
import { VisualNovelScreen } from './visualNovel';
import { HypothesisLabScreen } from './hypothesis';
import { ModelCompareScreen } from './modelCompare';
import { ExamMaterialsScreen } from './learning/examMaterials';
import { MarketResearchStarterScreen } from './marketResearch/MarketResearchStarterScreen';
import './widgets/host/builtin';
import './artifacts/editors/register';
import './toolsLibrary/register';
import { startUnsavedWindowGuard } from './shell/unsavedChanges';
import { setPaneUnsavedReporter } from './artifacts/editors/paneUnsaved';
import { useUnsavedInPane } from './tablet/unsavedInPane';

registerScreen({ name: 'Watchers', component: WatchersScreen });
registerScreen({ name: 'GameSheets', component: GameSheetsScreen });
registerScreen({ name: 'CanvasWidget', component: CanvasDesignerScreen });
registerScreen({ name: 'PdfForms', component: PdfFormScreen });
registerScreen({ name: 'Ontology', component: OntologyScreen });
registerScreen({ name: 'LiteratureReview', component: LiteratureReviewScreen });
// The how-to steps moved into the GitHub screen; the old address opens it.
registerScreen({ name: 'HowTo', component: HowToRedirect });
registerScreen({ name: 'LessonCards', component: LessonCardsScreen });
registerScreen({ name: 'LookUp', component: LookUpScreen });
registerScreen({ name: 'QuickAnswer', component: QuickAnswerScreen });
registerScreen({ name: 'FolderHelper', component: FolderHelperScreen });
registerScreen({ name: 'Jobs', component: JobsScreen });
registerScreen({ name: 'MyPractice', component: PracticeScreen });
registerScreen({ name: 'Telegram', component: TelegramScreen });
registerScreen({ name: 'Channels', component: ChannelsScreen });
// Documents across projects, reached from More on a phone.
registerScreen({ name: 'PhoneDocuments', component: DocumentsHubScreen });
// Combined screens: widgets, code tools and documents, each in one screen with tabs.
registerScreen({ name: 'WidgetStudio', component: WidgetStudioScreen });
registerScreen({ name: 'CodeWorkspace', component: CodeWorkspaceScreen });
registerScreen({ name: 'DocumentsWorkspace', component: DocumentsWorkspaceScreen });
registerScreen({ name: 'McpServers', component: McpServersScreen });
registerScreen({ name: 'Help', component: HelpScreen });
// One Work center for all autonomous work: chat turns, goals, long runs, teams, roles and device tasks (audit H07).
registerScreen({ name: 'WorkCenter', component: WorkCenterScreen });
// Hermes-agent settings: hooks, memory provider, backup servers and key pools, code sandbox backend, SSH hosts and local API.
registerScreen({ name: 'Hooks', component: HooksScreen });
registerScreen({ name: 'MemoryProvider', component: MemoryProviderScreen });
registerScreen({ name: 'BackupServers', component: BackupServersScreen });
registerScreen({ name: 'SandboxBackend', component: SandboxBackendScreen });
registerScreen({ name: 'SshHosts', component: SshHostsScreen });
registerScreen({ name: 'LocalApi', component: LocalApiScreen });
// Stage 2 consolidated hubs and mini apps. Old routes stay registered for saved deep links.
registerScreen({ name: 'LearningMemory', component: LearningMemoryHubScreen });
registerScreen({ name: 'KnowledgeLibrary', component: KnowledgeLibraryHubScreen });
registerScreen({ name: 'FilesFolders', component: FilesFoldersHubScreen });
registerScreen({ name: 'DocumentsData', component: DocumentsDataHubScreen });
registerScreen({ name: 'ConnectionsAutomation', component: ConnectionsAutomationHubScreen });
registerScreen({ name: 'PowerHub', component: PowerHubScreen });
registerScreen({ name: 'Learn', component: LearnHubScreen });
registerScreen({ name: 'AndroidAgentMode', component: AndroidAgentModeScreen });
registerScreen({ name: 'SyncConflict', component: SyncConflictScreen });
registerScreen({ name: 'UsageDetails', component: UsageDetailsScreen });
// Stage 3: story lessons, Hypothesis Lab, manual model comparison, exam sources and the Market Research starter.
registerScreen({ name: 'VisualNovel', component: VisualNovelScreen });
registerScreen({ name: 'HypothesisLab', component: HypothesisLabScreen });
registerScreen({ name: 'ModelCompare', component: ModelCompareScreen });
registerScreen({ name: 'ExamMaterials', component: ExamMaterialsScreen });
registerScreen({ name: 'MarketResearchStarter', component: MarketResearchStarterScreen });

// The canvas widget redraws itself on the phone; this keeps its data sources current while the app runs. Off without widget support.
startCanvasWidget();

// Web and Windows: ask before the window closes while a tool or editor has unsaved changes.
startUnsavedWindowGuard();

// Tablets and unfolded foldables: an editor in the side panel reports unsaved work, so closing or replacing the panel asks first.
setPaneUnsavedReporter(useUnsavedInPane);
