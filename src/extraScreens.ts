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
import { DocumentsHubScreen } from './phone/DocumentsHubScreen';
import './widgets/host/builtin';
import { startUnsavedWindowGuard } from './shell/unsavedChanges';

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
// Documents across projects, reached from More on a phone.
registerScreen({ name: 'PhoneDocuments', component: DocumentsHubScreen });

// The canvas widget redraws itself on the phone; this keeps its data sources current while the app runs. Off without widget support.
startCanvasWidget();

// Web and Windows: ask before the window closes while a tool or editor has unsaved changes.
startUnsavedWindowGuard();
