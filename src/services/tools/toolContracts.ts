/**
 * Executable contracts for every advertised built-in tool. Each contract states the stable id, inputs, platform
 * support, needed tools/permissions/keys, network and model needs, executor, output check and recovery path.
 * The status is resolved before it is shown and again at execution time by the tool dispatcher.
 */
import type { BuildTarget } from '../../platform/capabilities';
import { toolUnavailableReason, toolAvailableOnTarget, toolManifest, type ToolRuntimeState } from '../../platform/toolAvailability';
import { AVAILABLE_TOOLS } from './registry';
import type { ToolDefinition } from './types';

export type ContractStatus = 'Ready' | 'Setup required' | 'Permission required' | 'Offline unavailable' | 'Limited' | 'Unsupported' | 'Failed';

export interface ContractInput { name: string; type: string; required: boolean; description: string }

export interface ToolContract {
  id: string;
  name: string;
  displayName: string;
  description: string;
  inputs: ContractInput[];
  requiredTools: string[];
  optionalTools: string[];
  permissions: string[];
  projectScope: 'workspace' | 'chat' | 'local' | 'none';
  network: boolean;
  model: boolean;
  apiKeys: string[];
  platformSupport: Record<BuildTarget, 'supported' | 'limited' | 'unsupported'>;
  executor: { kind: 'built-in'; entry: string; handler: string; moduleRoute?: string };
  outputValidator: string;
  recoveryPath: string;
  status: ContractStatus;
  remedy: string;
  missing: string[];
  manifestDeclared: boolean;
}

function inputsOf(def: ToolDefinition): ContractInput[] {
  return (Object.entries(def.parameters ?? {}) as Array<[string, ToolDefinition['parameters'][string]]>).map(([name, p]) => ({
    name, type: p.type || 'string', required: !!p.required, description: p.description || '',
  }));
}

function statusFor(id: string, target: BuildTarget, runtime: ToolRuntimeState): { status: ContractStatus; remedy: string; missing: string[] } {
  const manifest = toolManifest(id);
  if (!manifest) return { status: 'Unsupported', remedy: 'The tool is not in the manifest, so it is blocked.', missing: ['manifest entry'] };
  const reason = toolUnavailableReason(id, target, runtime);
  if (!reason) return { status: 'Ready', remedy: '', missing: [] };
  if (/offline|internet|network/i.test(reason)) return { status: 'Offline unavailable', remedy: reason.replace(/^This build cannot run the \w+ tool\.\s*/, ''), missing: ['network'] };
  if (/permission|not granted|screen control is off|allow it/i.test(reason)) return { status: 'Permission required', remedy: reason.replace(/^This build cannot run the \w+ tool\.\s*/, ''), missing: ['permission'] };
  if (/api key|token/i.test(reason)) return { status: 'Setup required', remedy: reason.replace(/^This build cannot run the \w+ tool\.\s*/, ''), missing: [...(manifest.apiKeys ?? []).map((key) => `API key ${key}`)] };
  if (/load a model|connect a remote provider|model/i.test(reason)) return { status: 'Setup required', remedy: reason.replace(/^This build cannot run the \w+ tool\.\s*/, ''), missing: ['model'] };
  if (!toolAvailableOnTarget(id, target) || /windows app|only on|this build cannot/i.test(reason)) {
    return { status: 'Unsupported', remedy: reason.replace(/^This build cannot run the \w+ tool\.\s*/, ''), missing: [`platform ${target}`] };
  }
  return { status: 'Setup required', remedy: reason.replace(/^This build cannot run the \w+ tool\.\s*/, ''), missing: [] };
}

function platformSupportOf(id: string): Record<BuildTarget, 'supported' | 'limited' | 'unsupported'> {
  const support = (target: BuildTarget) => {
    if (!toolAvailableOnTarget(id, target)) return 'unsupported' as const;
    const manifest = toolManifest(id);
    return manifest?.optionalDependencies?.length ? 'limited' as const : 'supported' as const;
  };
  return { android: support('android'), windows: support('windows'), web: support('web') };
}

/** Builds one tool contract. Pure; the status uses the given build target and runtime facts. */
export function resolveToolContract(id: string, target: BuildTarget, runtime: ToolRuntimeState = {}): ToolContract | null {
  const def = AVAILABLE_TOOLS.find((tool) => tool.id === id);
  if (!def) return null;
  const manifest = toolManifest(id);
  const state = statusFor(id, target, runtime);
  const storage = manifest?.storage ?? [];
  const projectScope: ToolContract['projectScope'] = storage.includes('workspace') ? 'workspace' : storage.includes('local') ? 'local' : 'none';
  return {
    id: def.id,
    name: def.name,
    displayName: def.displayName,
    description: def.description,
    inputs: inputsOf(def),
    requiredTools: [],
    optionalTools: manifest?.optionalDependencies ?? [],
    permissions: manifest?.permissions ?? [],
    projectScope,
    network: !!(manifest?.requiresNetwork || def.requiresNetwork),
    model: !!manifest?.requiresModel,
    apiKeys: manifest?.apiKeys ?? [],
    platformSupport: platformSupportOf(id),
    executor: { kind: 'built-in', entry: 'executeToolCall', handler: 'dispatchTool' },
    outputValidator: 'Result contract: status ok, empty or error, with a readback for changes where the tool supports one.',
    recoveryPath: state.status === 'Ready'
      ? 'Retry once after a failure. If it still fails, check the result before repeating a write.'
      : 'Fix the missing prerequisite shown in the remedy, then run the same action again.',
    status: state.status,
    remedy: state.remedy,
    missing: state.missing,
    manifestDeclared: !!manifest,
  };
}

/** Contracts for every advertised built-in tool, in registry order. */
export function listToolContracts(target: BuildTarget, runtime: ToolRuntimeState = {}): ToolContract[] {
  return AVAILABLE_TOOLS.map((tool) => resolveToolContract(tool.id, target, runtime)).filter((item): item is ToolContract => !!item);
}

/** Input validation shared by the contract path. Returns a plain problem, or null when the input fits. */
export function validateToolInput(contract: ToolContract, input: Record<string, unknown>): string | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 'The tool input must be an object.';
  for (const field of contract.inputs) {
    if (field.required && (input[field.name] === undefined || input[field.name] === null || input[field.name] === '')) {
      return `${field.name} is required.`;
    }
  }
  return null;
}
