/**
 * Recursive dependency resolution (audit A01). A screen action names dependency ids; every dependency can require
 * more dependencies (for example `op:shell` requires `host:desktop-shell`). Resolution walks the whole tree, fails
 * closed on unknown nodes or cycles, and returns ready / needs-setup / blocked with a plain reason and setup hint.
 * The synchronous resolver is pure; actionReadiness.ts adds the live runtime probe that fills the context.
 */
import {
  capabilityFor, OPERATION_IDS, type BuildTarget, type OperationId,
} from './capabilities';
import { actionRequirementFor, declaredActionsFor, screenOperationDependencies, type ActionRequirement } from './actionManifest';
import { screenRequirement } from './screenManifest';

export type ProbeState = 'ready' | 'needs-setup' | 'blocked';
export type DependencyKind = 'operation' | 'model' | 'permission' | 'binary' | 'api-key' | 'host' | 'storage' | 'service';
export type PermissionName = 'microphone' | 'camera' | 'location' | 'device-calendar' | 'screen-control';
export type HostName = 'desktop-ext' | 'desktop-shell' | 'desktop-db' | 'desktop-api' | 'desktop-screen' | 'task-scheduler';

export interface DependencyContext {
  target: BuildTarget;
  /** When true, runtime facts are enforced (not-checked is not ready). The live probe sets this. */
  strictRuntime?: boolean;
  runtimeFacts?: Partial<Record<OperationId, {
    installed?: boolean; permissionGranted?: boolean; probeAttempted?: boolean; probeSucceeded?: boolean;
    degradedReason?: string; lastSuccessAt?: string | null;
  }>>;
  models?: { text?: boolean };
  permissions?: Partial<Record<PermissionName, boolean>>;
  binaries?: Record<string, boolean>;
  apiKeys?: Partial<Record<'xai' | 'github', boolean>>;
  hosts?: Partial<Record<HostName, boolean>>;
  storage?: Partial<Record<'local' | 'workspace', boolean>>;
  network?: boolean;
}

export interface DependencyNode {
  id: string;
  kind: DependencyKind;
  label: string;
  requires?: string[];
  evaluate: (context: DependencyContext) => { state: ProbeState; reason: string; setup?: string };
}

export interface DependencyResolution {
  id: string;
  kind: DependencyKind | 'unknown';
  label: string;
  state: ProbeState;
  reason: string;
  setup: string;
  children: DependencyResolution[];
  cycle?: boolean;
}

export interface ActionAvailability {
  screen: string;
  action: string;
  target: BuildTarget;
  /** False when the screen or action is missing from the manifests (fail closed). */
  declared: boolean;
  /** True for ready and needs-setup: a setup screen or a disabled control can still be opened/shown. */
  allowed: boolean;
  ready: boolean;
  status: ProbeState;
  reason: string;
  setup: string;
  dependencies: DependencyResolution[];
  optional: DependencyResolution[];
}

const READY = (reason = 'Works on this build.') => ({ state: 'ready' as const, reason, setup: '' });
const SETUP = (reason: string, setup: string) => ({ state: 'needs-setup' as const, reason, setup });
const BLOCKED = (reason: string, setup = '') => ({ state: 'blocked' as const, reason, setup });

const HOST_OPERATIONS: Partial<Record<OperationId, HostName>> = {
  'screen-control': 'desktop-ext',
  shell: 'desktop-shell',
  database: 'desktop-db',
  'desktop-tools': 'desktop-ext',
  'desktop-local-api': 'desktop-api',
  'telegram-bridge': 'desktop-ext',
};
const PERMISSION_OPERATIONS: Partial<Record<OperationId, PermissionName>> = {
  microphone: 'microphone',
  camera: 'camera',
  location: 'location',
  'device-calendar': 'device-calendar',
  'screen-control': 'screen-control',
};
const WINDOWS_APP = 'Use Atlantis for Windows.';

function hostFromRuntime(host: HostName): boolean {
  const bridge = (globalThis as { atlasHost?: { ext?: unknown; shell?: { run?: unknown }; db?: { query?: unknown }; api?: { status?: unknown } } }).atlasHost;
  if (!bridge) return false;
  if (host === 'desktop-ext' || host === 'desktop-screen') return typeof bridge.ext === 'function';
  if (host === 'desktop-shell') return typeof bridge.shell?.run === 'function';
  if (host === 'desktop-db') return typeof bridge.db?.query === 'function';
  if (host === 'desktop-api') return typeof bridge.api?.status === 'function';
  return false;
}

function makeHostNode(id: HostName, label: string, setupText: string): DependencyNode {
  return {
    id: `host:${id}`, kind: 'host', label,
    evaluate: (context) => {
      if (context.target !== 'windows') {
        return BLOCKED(`${label} needs the Windows app.`, WINDOWS_APP);
      }
      const known = context.hosts?.[id];
      if (known === true) return READY('The desktop host bridge is connected.');
      if (known === false || (known === undefined && !hostFromRuntime(id))) {
        return SETUP('The desktop host bridge is not connected.', setupText);
      }
      return READY('The desktop host bridge is connected.');
    },
  };
}

function makePermissionNode(name: PermissionName, label: string, setupText: string): DependencyNode {
  return {
    id: `permission:${name}`, kind: 'permission', label,
    evaluate: (context) => {
      const fact = context.permissions?.[name] ?? context.runtimeFacts?.[name as OperationId]?.permissionGranted;
      if (fact === true) return READY(`${label} is allowed.`);
      if (fact === false) return SETUP(`${label} is not allowed.`, setupText);
      return SETUP(`${label} has not been checked yet.`, setupText);
    },
  };
}

function makeBinaryNode(id: string, label: string, setupText: string): DependencyNode {
  return {
    id: `binary:${id}`, kind: 'binary', label,
    evaluate: (context) => {
      const fact = context.binaries?.[id];
      if (fact === true) return READY(`${label} is ready.`);
      if (fact === false) return SETUP(`${label} is not installed yet.`, setupText);
      return SETUP(`${label} has not been checked yet.`, setupText);
    },
  };
}

interface OperationFact {
  installed?: boolean;
  permissionGranted?: boolean;
  probeAttempted?: boolean;
  probeSucceeded?: boolean;
  degradedReason?: string;
}

function runtimeFactResult(
  operation: OperationId,
  cap: { reason: string; action: string },
  facts: OperationFact,
): { state: ProbeState; reason: string; setup?: string } | null {
  const probeOk = facts.probeSucceeded === true || facts.probeAttempted !== true;
  if (facts.installed === false) return SETUP(cap.action || cap.reason, cap.action);
  if (facts.permissionGranted === false) return SETUP(cap.reason, cap.action);
  if (!probeOk) return SETUP('The runtime check has not run yet.', cap.action || `Test ${operation} first.`);
  if (facts.degradedReason) return SETUP(facts.degradedReason, cap.action || `Test ${operation} again.`);
  return null;
}

function makeOperationNode(operation: OperationId): DependencyNode {
  const requires: string[] = [];
  const host = HOST_OPERATIONS[operation];
  if (host) requires.push(`host:${host}`);
  const permission = PERMISSION_OPERATIONS[operation];
  if (permission) requires.push(`permission:${permission}`);
  if (operation === 'speech-to-text') requires.push('binary:speech-model');
  if (operation === 'ocr-engine') requires.push('binary:ocr-engine');
  return {
    id: `op:${operation}`, kind: 'operation', label: `Platform support: ${operation}`,
    ...(requires.length ? { requires } : {}),
    evaluate: (context) => {
      const cap = capabilityFor(operation, context.target);
      if (cap.status === 'unavailable') return BLOCKED(cap.reason, cap.action);
      if (context.strictRuntime) {
        const facts = context.runtimeFacts?.[operation];
        if (facts) {
          const checked = runtimeFactResult(operation, cap, facts);
          if (checked) return checked;
        } else if (cap.status === 'needs-setup') {
          return SETUP(cap.reason, cap.action);
        }
      }
      // Voicebox on Windows is the concrete setup behind the voice-clone operation.
      if (operation === 'voice-clone' && context.target === 'windows' && context.binaries?.voicebox === true) {
        return READY('The desktop Voicebox server is set up.');
      }
      if (cap.status === 'needs-setup') return SETUP(cap.reason, cap.action);
      return READY(cap.reason);
    },
  };
}

const SIGNALS: Record<string, DependencyNode> = {
  'model:text': {
    id: 'model:text', kind: 'model', label: 'Text model',
    evaluate: (context) => {
      if (context.models?.text === true) return READY('A text model is selected and ready to use.');
      if (context.models?.text === false) return SETUP('No text model is loaded.', 'Open Models and load a text model, or connect a remote model.');
      return SETUP('Text model readiness has not been checked yet.', 'Open Models and load a text model, or connect a remote model.');
    },
  },
  'api-key:xai': {
    id: 'api-key:xai', kind: 'api-key', label: 'xAI API key',
    evaluate: (context) => context.apiKeys?.xai === true
      ? READY('The xAI API key is saved.')
      : SETUP('The xAI API key is missing.', 'Open Default tools > Web search and add an xAI API key.'),
  },
  'api-key:github': {
    id: 'api-key:github', kind: 'api-key', label: 'GitHub token',
    evaluate: (context) => context.apiKeys?.github === true
      ? READY('The GitHub token is saved.')
      : SETUP('The GitHub token is missing.', 'Open Settings > GitHub and add a token.'),
  },
  'storage:local': {
    id: 'storage:local', kind: 'storage', label: 'Local storage',
    evaluate: (context) => context.storage?.local === true
      ? READY('Local storage is writable.')
      : SETUP(context.storage?.local === false ? 'Local storage is not available.' : 'Local storage has not been checked yet.', 'Free device space or check that app storage is allowed, then try again.'),
  },
  'storage:workspace': {
    id: 'storage:workspace', kind: 'storage', label: 'Workspace storage',
    evaluate: (context) => context.storage?.workspace === true
      ? READY('Workspace storage is writable.')
      : SETUP('Workspace storage has not been checked yet.', 'Choose a writable workspace folder in Coding rules.'),
  },
  network: {
    id: 'network', kind: 'service', label: 'Internet connection',
    evaluate: (context) => {
      if (context.network === true) return READY('A network connection is available.');
      if (context.network === false) return SETUP('No internet connection is available, or Off-grid mode is on.', 'Connect to the internet and turn off Off-grid mode.');
      return SETUP('Network availability has not been checked yet.', 'Connect to the internet and turn off Off-grid mode.');
    },
  },
  'binary:voicebox': {
    id: 'binary:voicebox', kind: 'binary', label: 'Desktop Voicebox server',
    evaluate: (context) => {
      if (context.target === 'android') return READY('Android uses its local cloning voice instead of Voicebox.');
      if (context.target !== 'windows') return BLOCKED('Voicebox runs only in Atlantis for Windows.', 'Use the Android app or Atlantis for Windows.');
      if (context.binaries?.voicebox === true) return READY('The desktop Voicebox server is set up.');
      if (context.binaries?.voicebox === false) return SETUP('The desktop Voicebox server is not set up yet.', 'Open Settings, Voice and set up the desktop voice server.');
      return SETUP('The desktop Voicebox server has not been checked yet.', 'Open Settings, Voice and check or set up the desktop voice server.');
    },
  },
  'binary:node': {
    id: 'binary:node', kind: 'binary', label: 'Node.js runtime for scheduled paper tests',
    evaluate: (context) => {
      if (context.target !== 'windows') return BLOCKED('Scheduled paper tests run only in Atlantis for Windows.', 'Use the manual paper run on this build.');
      if (context.binaries?.node === true) return READY('Node.js was found on this PC.');
      if (context.binaries?.node === false) return SETUP('Node.js was not found for the Windows scheduled task.', 'Install Node.js for Windows or set ATLAS_PAPER_NODE_PATH to node.exe, then check again.');
      return SETUP('Node.js has not been checked yet for the scheduled paper task.', 'Check setup again in the Windows app.');
    },
  },
  'binary:android-voice-lab': {
    id: 'binary:android-voice-lab', kind: 'binary', label: 'Android cloning voice',
    evaluate: (context) => {
      if (context.target !== 'android') {
        return BLOCKED('The Android voice lab test runs only in the Android app.', 'On Windows use the Voicebox server.');
      }
      if (context.binaries?.['android-voice-lab'] === true) return READY('The Android cloning voice is available.');
      return SETUP('The Android cloning voice is not available on this device.', 'Use a phone with the cloning voice or install the Android voice engine.');
    },
  },
};

/** Host, permission and binary nodes not derived from an operation. */
const EXTRA_HOSTS: Array<[HostName, string, string]> = [
  ['desktop-ext', 'Desktop helper bridge', 'Use the installed Windows app and allow desktop helpers.'],
  ['desktop-shell', 'Desktop shell bridge', 'Use the installed Windows app and allow shell commands.'],
  ['desktop-db', 'Desktop database bridge', 'Use the installed Windows app and open a database.'],
  ['desktop-api', 'Desktop local API bridge', 'Use the installed Windows app and turn on the local API server.'],
  ['desktop-screen', 'Windows screen-control bridge', 'Use the installed Windows app, turn on Screen control and approve the host grant.'],
  ['task-scheduler', 'Windows Task Scheduler bridge', 'Open Hypothesis Lab > Paper test in the installed Windows app and enable the scheduled runner.'],
];

function buildNodes(): Record<string, DependencyNode> {
  const nodes: Record<string, DependencyNode> = {};
  for (const operation of OPERATION_IDS) {
    const node = makeOperationNode(operation);
    nodes[node.id] = node;
  }
  for (const [name, label, setup] of EXTRA_HOSTS) {
    const node = makeHostNode(name, label, setup);
    nodes[node.id] = node;
  }
  nodes['permission:microphone'] = makePermissionNode('microphone', 'Microphone permission', 'Allow microphone access in the device settings or when Android asks. Run a short microphone test to check input.');
  nodes['permission:camera'] = makePermissionNode('camera', 'Camera permission', 'Allow camera access in the device settings or when Android asks.');
  nodes['permission:location'] = makePermissionNode('location', 'Location permission', 'Allow location access in the device settings or when Android asks.');
  nodes['permission:device-calendar'] = makePermissionNode('device-calendar', 'Calendar permission', 'Allow calendar access in the device settings or when Android asks.');
  nodes['permission:screen-control'] = makePermissionNode('screen-control', 'Screen-control permission', 'Turn on Screen control in the chat and approve the host grant.');
  nodes['binary:python'] = makeBinaryNode('python', 'Python runtime', 'Open Code sandbox and run a Python program once to download its engine.');
  nodes['binary:typescript'] = makeBinaryNode('typescript', 'TypeScript runtime', 'Open Code sandbox and compile a TypeScript program once to download its engine.');
  nodes['binary:speech-model'] = makeBinaryNode('speech-model', 'Speech recognition model', 'Download a speech model in Models > Discover.');
  nodes['binary:ocr-engine'] = makeBinaryNode('ocr-engine', 'OCR engine', 'Set up Windows OCR on this PC or attach a vision model.');
  Object.assign(nodes, SIGNALS);
  return nodes;
}

export const DEPENDENCY_NODES: Record<string, DependencyNode> = Object.freeze(buildNodes());

function mergeState(states: ProbeState[]): ProbeState {
  if (states.includes('blocked')) return 'blocked';
  if (states.includes('needs-setup')) return 'needs-setup';
  return 'ready';
}

function unknownResolution(id: string, reason: string): DependencyResolution {
  return { id, kind: 'unknown', label: id, state: 'blocked', reason, setup: 'Declare this dependency in dependencyGraph.ts.', children: [] };
}

/** Recursively resolves one dependency id to ready / needs-setup / blocked. Cycles and unknown ids fail closed. */
export function resolveDependency(
  id: string,
  context: DependencyContext,
  seen: readonly string[] = [],
): DependencyResolution {
  const node = Object.prototype.hasOwnProperty.call(DEPENDENCY_NODES, id) ? DEPENDENCY_NODES[id] : undefined;
  if (!node) return unknownResolution(id, `The dependency "${id}" is not declared.`);
  if (seen.includes(id)) {
    return { id, kind: node.kind, label: node.label, state: 'blocked', reason: `The dependency "${id}" has a circular requirement.`, setup: 'Fix its declaration in dependencyGraph.ts.', children: [], cycle: true };
  }
  const path = [...seen, id];
  const children = (node.requires ?? []).map((childId) => resolveDependency(childId, context, path));
  const own = node.evaluate(context);
  const state = mergeState([own.state, ...children.map((child) => child.state)]);
  const trouble = children.find((child) => child.state === 'blocked')
    ?? children.find((child) => child.state === 'needs-setup');
  if (trouble && own.state === 'ready') {
    return { id, kind: node.kind, label: node.label, state: trouble.state, reason: `${node.label}: ${trouble.reason}`, setup: trouble.setup, children };
  }
  return { id, kind: node.kind, label: node.label, state, reason: own.reason, setup: own.setup ?? '', children };
}

interface UndeclaredInput {
  screen: string;
  action: string;
  target: BuildTarget;
  reason: string;
  setup: string;
}

function undeclared(input: UndeclaredInput): ActionAvailability {
  return {
    screen: input.screen, action: input.action, target: input.target, declared: false, allowed: false, ready: false, status: 'blocked',
    reason: input.reason, setup: input.setup, dependencies: [], optional: [],
  };
}

/**
 * Resolve one screen action with its screen prerequisites and action dependencies. Undeclared screens and
 * undeclared actions are blocked. `needs-setup` stays allowed so a setup screen or disabled control can open.
 */
export function resolveAction(
  screen: string,
  action: string,
  context: DependencyContext,
): ActionAvailability {
  const screenReq = screenRequirement(screen);
  if (!screenReq) {
    return undeclared({ screen, action, target: context.target, reason: `The screen "${screen}" is not declared in the capability manifest.`, setup: 'Declare the screen in screenManifest.ts.' });
  }
  const requirement: ActionRequirement | undefined = actionRequirementFor(screen, action);
  if (!requirement) {
    return undeclared({ screen, action, target: context.target, reason: `The action "${action}" on "${screen}" is not declared in the action manifest.`, setup: 'Declare the action in actionManifest.ts before wiring it.' });
  }
  const dependencyIds = dedupeDependencyIds([
    ...screenOperationDependencies(screenReq.operations),
    ...requirement.dependencies,
  ]);
  const dependencies = dependencyIds.map((id) => resolveDependency(id, context));
  const optional = (requirement.optional ?? []).map((id) => resolveDependency(id, context));
  const status = mergeState(dependencies.map((dep) => dep.state));
  const firstBlocked = dependencies.find((dep) => dep.state === 'blocked');
  const firstSetup = dependencies.find((dep) => dep.state === 'needs-setup');
  const trouble = firstBlocked ?? firstSetup;
  const reason = trouble ? `${trouble.label}: ${trouble.reason}` : (requirement.note ?? screenReq.note ?? 'Works on this build.');
  return {
    screen, action, target: context.target, declared: true, allowed: status !== 'blocked', ready: status === 'ready',
    status, reason, setup: trouble?.setup ?? '', dependencies, optional,
  };
}

function dedupeDependencyIds(ids: string[]): string[] {
  return [...new Set(ids)];
}

/** Every declared action id for one screen, including the generated `open` action. */
export function declaredActionIds(screen: string): string[] {
  const screenReq = screenRequirement(screen);
  if (!screenReq) return [];
  return Object.keys(declaredActionsFor(screen));
}
