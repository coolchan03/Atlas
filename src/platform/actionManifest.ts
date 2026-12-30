/**
 * Per-screen action dependency declarations (audit A01). A screen name alone never proves that an action works:
 * every action names the dependencies that must be ready before it runs. Actions not listed here (other than the
 * generated `open` entry) fail closed in actionReadiness.ts. Dependency ids are resolved recursively by
 * dependencyGraph.ts, so a missing permission, model, binary, API key, host or storage stops the parent action.
 */
import { OPERATION_IDS, type OperationId } from './capabilities';

export interface ActionRequirement {
  /** Dependency ids that must all be ready before the action runs. */
  dependencies: string[];
  /** Dependencies that are reported as notes only; they never block the action. */
  optional?: string[];
  /** Plain note shown with the action. */
  note?: string;
}

const operationDependency = (operation: OperationId): string => `op:${operation}`;

/** Operations that screen-level navigation checks as entry requirements. */
export function screenOperationDependencies(operations: readonly OperationId[]): string[] {
  return operations.map(operationDependency);
}

/**
 * Key executable actions on the screens named by the audit, plus the main model-backed features. Screens not listed
 * still get the generated `open` action from declaredActionsFor; any other action id is blocked as undeclared.
 */
export const SCREEN_ACTIONS: Record<string, Record<string, ActionRequirement>> = {
  AndroidAgentMode: {
    open: { dependencies: [] },
    'start-job': { dependencies: ['model:text', 'storage:local'], note: 'Starting a job needs a loaded text model and local job storage.' },
    'resume-job': { dependencies: ['model:text', 'storage:local'], note: 'Resume uses the saved checkpoints and a loaded text model.' },
    'stop-job': { dependencies: [] },
    refresh: { dependencies: [] },
  },
  AtlasHub: { open: { dependencies: [] }, 'open-tool': { dependencies: ['op:offline-emergency'] } },
  Backup: {
    open: { dependencies: [] },
    'create-backup': { dependencies: ['op:file-save', 'storage:local'] },
    'restore-backup': { dependencies: ['op:documents-picker', 'storage:local'] },
    'nearby-sync': { dependencies: ['op:nearby-sync'], note: 'Nearby sync needs Android or the Windows app.' },
  },
  Browser: {
    open: { dependencies: [] },
    'browse-page': { dependencies: ['op:browser-webview', 'network'] },
    'agent-use': { dependencies: ['op:browser-webview', 'network'] },
  },
  Call: {
    open: { dependencies: [] },
    'start-call': { dependencies: ['op:microphone', 'op:speech-to-text', 'op:text-to-speech'] },
  },
  CallSetup: { open: { dependencies: [] }, 'test-microphone': { dependencies: ['op:microphone'] } },
  CanvasWidget: {
    open: { dependencies: ['op:home-widgets'] },
    'save-widget': { dependencies: ['op:home-widgets', 'storage:local'] },
    'publish-home-screen': { dependencies: ['op:home-widgets'] },
  },
  Chat: {
    open: { dependencies: [] },
    'send-message': { dependencies: ['model:text', 'storage:local'], note: 'A reply needs a loaded local model or a connected remote model.' },
    'attach-file': { dependencies: ['op:documents-picker'] },
    'share-text': { dependencies: ['op:clipboard'] },
  },
  CodeSandbox: {
    open: { dependencies: [] },
    'run-javascript': { dependencies: [] },
    'run-python': { dependencies: ['binary:python'] },
    'run-typescript': { dependencies: ['binary:typescript'] },
    'import-file': { dependencies: ['op:documents-picker'] },
    'save-snippet': { dependencies: ['storage:local'] },
  },
  Compass: { open: { dependencies: ['op:compass'] }, 'start-compass': { dependencies: ['op:compass'] } },
  Database: {
    open: { dependencies: ['op:database'] },
    'open-database': { dependencies: ['op:database', 'host:desktop-db'] },
    'run-query': { dependencies: ['op:database', 'host:desktop-db'] },
  },
  DocumentsData: {
    open: { dependencies: [] },
    'import-document': { dependencies: ['op:documents-picker'] },
    'save-document': { dependencies: ['storage:local'] },
  },
  Emergency: { open: { dependencies: ['op:offline-emergency'] } },
  GitHub: {
    open: { dependencies: [] },
    connect: { dependencies: ['api-key:github', 'storage:local'] },
    'list-repos': { dependencies: ['api-key:github', 'network'] },
    'create-pr': { dependencies: ['api-key:github', 'network'] },
  },
  Home: { open: { dependencies: [] }, 'send-message': { dependencies: ['model:text'] } },
  HypothesisLab: {
    open: { dependencies: [] },
    'import-data': { dependencies: ['op:documents-picker'], note: 'CSV files are read through the document picker on this build.' },
    'run-baseline': { dependencies: ['storage:local'], note: 'The baseline runs in code and saves its report locally.' },
    'run-test': { dependencies: ['storage:local'], note: 'The test runs in code and saves its report locally.' },
    'start-paper-test': { dependencies: ['host:task-scheduler', 'binary:node', 'storage:local'], note: 'Daily paper tests use Windows Task Scheduler and node.exe.' },
    'stop-paper-test': { dependencies: ['host:task-scheduler'] },
  },
  Learn: {
    open: { dependencies: [] },
    'start-session': { dependencies: ['model:text', 'storage:local'] },
    'teach-ai': { dependencies: ['model:text', 'storage:local'] },
  },
  LocalApi: {
    open: { dependencies: [] },
    'start-server': { dependencies: ['op:desktop-local-api', 'host:desktop-api'] },
    'stop-server': { dependencies: ['op:desktop-local-api', 'host:desktop-api'] },
  },
  LookUp: {
    open: { dependencies: [] },
    'take-photo': { dependencies: ['op:camera'] },
    'read-text': { dependencies: ['op:camera', 'op:ocr-engine'] },
  },
  McpServers: {
    open: { dependencies: [] },
    'add-remote-server': { dependencies: ['storage:local'], optional: ['network'] },
    'add-local-command': { dependencies: ['host:desktop-ext', 'storage:local'], note: 'Local command servers run only in the Windows app.' },
    'connect-server': { dependencies: ['storage:local'], optional: ['network'] },
    'remove-server': { dependencies: ['storage:local'] },
  },
  MetalDetector: { open: { dependencies: ['op:magnetometer'] }, 'start-scan': { dependencies: ['op:magnetometer'] } },
  ModelHub: {
    open: { dependencies: [] },
    'download-model': { dependencies: ['network', 'storage:local'] },
    'load-model': { dependencies: ['storage:local'] },
  },
  NoiseMeter: { open: { dependencies: ['op:microphone'] }, 'start-measure': { dependencies: ['op:microphone'] } },
  PdfForms: {
    open: { dependencies: ['op:binary-file-write'] },
    'fill-form': { dependencies: ['op:binary-file-write', 'op:documents-picker'] },
  },
  Pedometer: { open: { dependencies: ['op:pedometer'] }, 'start-counting': { dependencies: ['op:pedometer'] } },
  PhotoStudio: { open: { dependencies: ['op:camera'] }, 'take-photo': { dependencies: ['op:camera'] } },
  ReadAloud: { open: { dependencies: ['op:text-to-speech'] }, speak: { dependencies: ['op:text-to-speech'] } },
  Recorder: {
    open: { dependencies: [] },
    'start-recording': { dependencies: ['op:microphone', 'op:speech-to-text'] },
    'transcribe-recording': { dependencies: ['op:speech-to-text', 'storage:local'] },
  },
  Roundtable: {
    open: { dependencies: [] },
    'start-session': { dependencies: ['model:text', 'storage:local'] },
    rerun: { dependencies: ['model:text', 'storage:local'] },
    'delete-session': { dependencies: ['storage:local'] },
  },
  Schedule: {
    open: { dependencies: [] },
    'create-task': { dependencies: ['op:background-tasks', 'storage:local'] },
    'run-task-now': { dependencies: ['op:background-tasks', 'model:text'] },
  },
  Sensors: { open: { dependencies: ['op:location', 'op:motion-sensors'] } },
  Settings: { open: { dependencies: [] }, save: { dependencies: ['storage:local'] } },
  Skills: { open: { dependencies: [] }, 'run-skill': { dependencies: ['model:text', 'storage:local'] } },
  SshHosts: {
    open: { dependencies: [], optional: ['op:desktop-tools'] },
    'add-host': { dependencies: ['storage:local'], note: 'Hosts are saved on every build; running commands and SFTP need OpenSSH in the Windows app.' },
    'test-host': { dependencies: ['op:shell'], note: 'Testing a host runs OpenSSH through the Windows desktop host.' },
    'run-command': { dependencies: ['op:shell'] },
    'transfer-file': { dependencies: ['op:shell'] },
  },
  AnalysisTools: {
    open: { dependencies: [] },
    'run-analysis': { dependencies: ['storage:local'] },
  },
  Statistics: {
    open: { dependencies: [] },
    'run-analysis': { dependencies: ['storage:local'] },
    'import-data': { dependencies: ['op:documents-picker'] },
  },
  StormWatch: { open: { dependencies: ['op:barometer'] }, 'start-watch': { dependencies: ['op:barometer'] } },
  TeachBack: {
    open: { dependencies: [] },
    'start-session': { dependencies: ['model:text', 'storage:local'], optional: ['op:speech-to-text'] },
  },
  Telegram: {
    open: { dependencies: ['op:telegram-bridge'] },
    'start-bridge': { dependencies: ['op:telegram-bridge', 'host:desktop-ext'] },
    'stop-bridge': { dependencies: ['op:telegram-bridge', 'host:desktop-ext'] },
  },
  Trail: {
    open: { dependencies: ['op:location', 'op:background-tasks', 'op:motion-sensors'] },
    'start-trail': { dependencies: ['op:location', 'op:background-tasks', 'op:motion-sensors'] },
  },
  Translator: {
    open: { dependencies: [] },
    translate: { dependencies: ['storage:local'], optional: ['op:camera', 'op:speech-to-text', 'model:text'] },
  },
  VisualNovel: {
    open: { dependencies: [] },
    'start-lesson': { dependencies: ['storage:local'] },
    'start-ai-scene': { dependencies: ['model:text', 'storage:local'] },
  },
  VoiceLab: {
    open: { dependencies: [] },
    'run-voice-lab': { dependencies: ['op:voice-clone', 'binary:android-voice-lab'] },
    'clone-voice': { dependencies: ['op:voice-clone', 'binary:voicebox'] },
    'setup-voicebox': { dependencies: ['op:voice-clone', 'host:desktop-ext', 'network'] },
    'start-voicebox': { dependencies: ['op:voice-clone', 'host:desktop-ext', 'binary:voicebox'] },
    'list-voicebox-profiles': { dependencies: ['op:voice-clone', 'host:desktop-ext', 'binary:voicebox'] },
  },
  WidgetDesigner: { open: { dependencies: ['op:widget-designer'] } },
  WidgetStudio: {
    open: { dependencies: ['op:in-app-widgets'] },
    'design-widget': { dependencies: ['op:in-app-widgets'] },
    'save-widget': { dependencies: ['op:in-app-widgets', 'storage:local'] },
    'publish-home-screen': { dependencies: ['op:home-widgets'], note: 'Placing widgets on the home screen needs Android.' },
  },
};

/** Every action declared for a screen. All screens get a generated `open` action; extras come from SCREEN_ACTIONS. */
export function declaredActionsFor(screen: string): Record<string, ActionRequirement> {
  const declared = SCREEN_ACTIONS[screen];
  if (!declared) return { open: { dependencies: [] } };
  if (Object.prototype.hasOwnProperty.call(declared, 'open')) return declared;
  return { open: { dependencies: [] }, ...declared };
}

/** The declaration for one action, or undefined when the action was never declared (fail closed). */
export function actionRequirementFor(screen: string, action: string): ActionRequirement | undefined {
  const actions = declaredActionsFor(screen);
  return Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : undefined;
}

/** Operation dependency ids that are valid; used by coverage tests. */
export const KNOWN_OPERATION_DEPENDENCIES: readonly string[] = OPERATION_IDS.map(operationDependency);
