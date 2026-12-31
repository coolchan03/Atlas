/**
 * Runtime capability state (final candidate audit L29). One plain status per feature, based on the current build,
 * loaded model, configured servers and reader availability. A capability is not marked available when a required
 * runtime, provider or permission is missing. These checks are local facts; they do not replace real device tests.
 */
import type { BuildTarget } from '../platform/featureSupport';

export type RuntimeCapabilityStatus =
  | 'available'
  | 'setup-needed'
  | 'unsupported'
  | 'temporarily-unavailable'
  | 'requires-approval';

export const RUNTIME_STATUS_LABEL: Record<RuntimeCapabilityStatus, string> = {
  available: 'Available',
  'setup-needed': 'Setup Needed',
  unsupported: 'Unsupported',
  'temporarily-unavailable': 'Temporarily Unavailable',
  'requires-approval': 'Requires Approval',
};

export type RuntimeCapabilityId =
  | 'chat'
  | 'local-model'
  | 'remote-model'
  | 'browser'
  | 'android-apps'
  | 'windows-computer'
  | 'mcp'
  | 'skills'
  | 'scheduling'
  | 'work-recovery'
  | 'receipt-ocr';

export interface RuntimeFacts {
  target: BuildTarget;
  localModelLoaded: boolean;
  remoteModelReady: boolean;
  /** True when this build has the in-app browser view. */
  browserHost?: boolean;
  /** True when the Windows desktop host is attached. */
  desktopHost?: boolean;
  /** Enabled MCP servers and those whose last check succeeded. */
  mcpTotal?: number;
  mcpConnected?: number;
  /** True when a device text reader or loaded local vision model can read a receipt photo. */
  ocrAvailable?: boolean;
}

export interface RuntimeCapability {
  id: RuntimeCapabilityId;
  label: string;
  status: RuntimeCapabilityStatus;
  detail: string;
}

function modelCapability(facts: RuntimeFacts): RuntimeCapability[] {
  const anyModel = facts.localModelLoaded || facts.remoteModelReady;
  return [
    {
      id: 'chat',
      label: 'Chat replies',
      status: anyModel ? 'available' : 'setup-needed',
      detail: anyModel ? 'A model is ready to answer.' : 'Choose or load a local model, or connect a remote server, in Models.',
    },
    {
      id: 'local-model',
      label: 'On-device model',
      status: facts.localModelLoaded ? 'available' : 'setup-needed',
      detail: facts.localModelLoaded ? 'A local model is loaded. Prompts stay on this device.' : 'Download and load a local model in Models.',
    },
    {
      id: 'remote-model',
      label: 'Remote model',
      status: facts.remoteModelReady ? 'available' : 'setup-needed',
      detail: facts.remoteModelReady ? 'A remote model is selected. Its server receives the prompt and tool results.' : 'Add a remote server and select one of its models in Models.',
    },
  ];
}

function platformCapabilities(facts: RuntimeFacts): RuntimeCapability[] {
  const browserHost = facts.browserHost ?? facts.target !== 'web';
  const desktopHost = facts.desktopHost ?? facts.target === 'windows';
  const browser = facts.target === 'web'
    ? { status: 'unsupported' as const, detail: 'The web build has no built-in browser. Use web search and read page instead.' }
    : browserHost
      ? { status: 'available' as const, detail: 'Browser tabs work on this build. Payment, delete, send and form actions ask first.' }
      : { status: 'temporarily-unavailable' as const, detail: 'The browser host is not connected right now. Open the Browser screen and try again.' };
  const windows = facts.target !== 'windows'
    ? { status: 'unsupported' as const, detail: 'Desktop screen and shell control need the Windows app.' }
    : desktopHost
      ? { status: 'available' as const, detail: 'Screen and shell tools exist on this Windows app. Risky actions ask first; a real Windows security check is still required.' }
      : { status: 'temporarily-unavailable' as const, detail: 'The Windows desktop host is not connected right now.' };
  return [
    { id: 'browser', label: 'In-app browser', ...browser },
    ...(facts.target === 'android' ? [{ id: 'android-apps' as const, label: 'Control other Android apps', status: 'unsupported' as const, detail: 'Android cannot control other installed apps. Use manual steps or the in-app browser.' }] : []),
    { id: 'windows-computer', label: 'Windows computer use', ...windows },
  ];
}

function serviceCapabilities(facts: RuntimeFacts): RuntimeCapability[] {
  const mcpTotal = facts.mcpTotal ?? 0;
  const mcpConnected = facts.mcpConnected ?? 0;
  let mcp: Pick<RuntimeCapability, 'status' | 'detail'>;
  if (mcpTotal === 0) {
    mcp = { status: 'setup-needed', detail: 'Add a tool server in Settings, MCP tool servers.' };
  } else if (mcpConnected === 0) {
    mcp = { status: 'temporarily-unavailable', detail: 'Saved MCP servers are not connected. Check the server, token or sign-in.' };
  } else {
    mcp = { status: 'requires-approval', detail: `${mcpConnected} of ${mcpTotal} enabled servers connected. Each tool call asks for your approval.` };
  }
  const scheduling = facts.target === 'web'
    ? { status: 'temporarily-unavailable' as const, detail: 'Scheduled tasks run only while this browser tab stays open.' }
    : { status: 'available' as const, detail: 'Scheduled tasks follow the background rules of this platform. Check timing and battery limits on a real device.' };
  const ocr = facts.ocrAvailable
    ? { status: 'available' as const, detail: 'A device text reader or loaded local vision model can read receipt photos.' }
    : { status: 'setup-needed' as const, detail: 'No receipt reader is ready. Load a vision model or enter the receipt text by hand.' };
  return [
    { id: 'mcp', label: 'MCP tool servers', ...mcp },
    { id: 'skills', label: 'Skills', status: 'available', detail: 'Instruction skills work here. Script-backed skills need a supported runtime and approval.' },
    { id: 'scheduling', label: 'Scheduled tasks', ...scheduling },
    { id: 'work-recovery', label: 'Work recovery', status: 'available', detail: 'Running, waiting, failed and finished work is listed in Work with Resume, Stop and Retry controls.' },
    { id: 'receipt-ocr', label: 'Receipt photo reader', ...ocr },
  ];
}

/** One capability list from plain local facts. Pure. */
export function buildRuntimeCapabilities(facts: RuntimeFacts): RuntimeCapability[] {
  return [...modelCapability(facts), ...platformCapabilities(facts), ...serviceCapabilities(facts)];
}

/** Read the current facts from the app stores without throwing when a store is not ready. */
export function liveRuntimeFacts(): RuntimeFacts {
  const { currentTarget } = require('../platform/featureSupport') as typeof import('../platform/featureSupport');
  const target = currentTarget();
  let localModelLoaded = false;
  let remoteModelReady = false;
  let mcpTotal = 0;
  let mcpConnected = 0;
  let ocrAvailable = false;
  try {
    const app = (require('../stores/appStore') as typeof import('../stores/appStore')).useAppStore.getState();
    localModelLoaded = !!app.loadedTextModelId;
  } catch { /* app store not ready */ }
  try {
    const remote = (require('../stores/remoteServerStore') as typeof import('../stores/remoteServerStore')).useRemoteServerStore.getState();
    remoteModelReady = !!remote.activeRemoteTextModelId;
  } catch { /* remote store not ready */ }
  try {
    const mcp = (require('../stores/mcpStore') as typeof import('../stores/mcpStore')).useMcpStore.getState();
    const enabled = mcp.servers.filter((server) => server.enabled);
    mcpTotal = enabled.length;
    mcpConnected = enabled.filter((server) => server.status === 'ok').length;
  } catch { /* MCP store not ready */ }
  try {
    const { receiptReaderAvailability } = require('../services/tools/receiptDeviceReader') as typeof import('../services/tools/receiptDeviceReader');
    ocrAvailable = receiptReaderAvailability().available;
  } catch { /* receipt reader not ready */ }
  return {
    target,
    localModelLoaded,
    remoteModelReady,
    browserHost: target !== 'web',
    desktopHost: target === 'windows',
    mcpTotal,
    mcpConnected,
    ocrAvailable,
  };
}
