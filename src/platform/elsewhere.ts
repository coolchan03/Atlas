/** What this version of Atlantis leaves out, and which versions have it. Read from the capability matrix, so it cannot drift. */
import { agentModeOffered } from './agentScope';
import { BUILD_TARGETS, capabilityStatus, type BuildTarget, type OperationId } from './capabilities';

export const TARGET_NAMES: Record<BuildTarget, string> = { android: 'Android', web: 'Web', windows: 'Windows' };

/** Plain names for the features that exist on some versions only. An operation not named here is not a feature of its own. */
const FEATURES: Partial<Record<OperationId, string>> = {
  'screen-control': 'Screen, mouse and keyboard control by the agent',
  shell: 'PowerShell commands, hooks and running programs',
  database: 'Database browser',
  'desktop-tools': 'Desktop tools, such as SSH hosts and local MCP servers (Aera and Taxora)',
  'desktop-local-api': 'Local API server for other programs',
  'telegram-bridge': 'Telegram bridge',
  'android-agent-mode': 'Android Agent Mode',
  'browser-webview': 'In-app browser the agent can drive',
  'nearby-sync': 'Nearby sync between devices (exchange files work everywhere)',
  'home-widgets': 'Home-screen widgets',
  'device-calendar': 'Writing to the device calendar',
  location: 'GPS location',
  'motion-sensors': 'Motion sensors',
  compass: 'Compass',
  magnetometer: 'Metal detector',
  barometer: 'Storm watch (air pressure)',
  pedometer: 'Step counter',
  'voice-clone': 'Voice cloning',
  'voice-lab': 'Voice measurement lab',
  'binary-file-write': 'Filling PDF forms',
  'offline-emergency': 'Offline emergency hub',
};

export interface ElsewhereFeature { operation: OperationId | 'agent-mode'; name: string; on: string[] }

export function featuresElsewhere(target: BuildTarget): ElsewhereFeature[] {
  const agentMode: ElsewhereFeature[] = agentModeOffered(target) ? [] : [{
    operation: 'agent-mode', name: 'Agent mode (the assistant working through a task on its own)',
    on: BUILD_TARGETS.filter((t) => agentModeOffered(t)).map((t) => TARGET_NAMES[t]),
  }];
  return [...agentMode, ...(Object.entries(FEATURES) as Array<[OperationId, string]>)
    .filter(([operation]) => capabilityStatus(operation, target) === 'unavailable')
    .map(([operation, name]) => ({
      operation, name,
      on: BUILD_TARGETS.filter((t) => capabilityStatus(operation, t) !== 'unavailable').map((t) => TARGET_NAMES[t]),
    }))];
}
