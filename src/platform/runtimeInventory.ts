/**
 * Runtime inventory (audit A01/A02, sections D and G). Reads the live screen, action, tool and skill lists and
 * compares them with the checked-in manifests. Any executable screen/tool missing a declaration, unknown dependency
 * id or unknown capability operation is reported as a blocking gap, so drift is visible to tests and acceptance.
 */
import { OPERATION_IDS, type BuildTarget } from './capabilities';
import { declaredScreenNames, screenRequirement } from './screenManifest';
import { declaredActionsFor, actionRequirementFor } from './actionManifest';
import {
  declaredActionIds, DEPENDENCY_NODES, resolveAction, type DependencyContext,
} from './dependencyGraph';
import { declaredToolIds, isToolDeclared, toolManifest, type ToolAdapterId } from './toolManifest';
import { toolDependencyIds } from './toolAvailability';

const ADAPTER_IDS: readonly ToolAdapterId[] = [
  'in-app', 'model', 'network', 'sandbox', 'browser-webview', 'device-calendar',
  'windows-shell', 'windows-db', 'windows-desktop', 'windows-screen', 'android-native',
];

export interface InventoryScreen {
  name: string;
  declared: boolean;
  operations: string[];
  optional: string[];
  actions: Array<{ id: string; dependencies: string[]; declared: boolean }>;
}

export interface InventoryTool {
  id: string;
  declared: boolean;
  operations: string[];
  adapter: string | null;
  dependencyIds: string[];
  availableOn: Record<BuildTarget, boolean>;
}

export interface InventorySkill {
  name: string;
  needs: string[];
  requiresSecrets: string[];
  platforms: string[];
  instructionOnly: boolean;
  recipeOnly: boolean;
  source?: string;
}

export interface UnknownDependencyGap {
  screen: string;
  action: string;
  dependency: string;
}

export interface RuntimeInventory {
  targets: BuildTarget[];
  screens: InventoryScreen[];
  tools: InventoryTool[];
  skills: InventorySkill[];
  gaps: {
    undeclaredScreens: string[];
    screensNotInventoried: string[];
    screensMissingActions: string[];
    openOnlyScreens: string[];
    unknownScreenOperations: Array<{ screen: string; operation: string }>;
    unknownDependencies: UnknownDependencyGap[];
    undeclaredTools: string[];
    declaredToolsNotInApp: string[];
    unknownToolOperations: Array<{ tool: string; operation: string }>;
    toolsWithoutRuntimeAdapter: string[];
    duplicateSkillNames: string[];
    skillsMissingSource: string[];
    recipeOnlySkills: string[];
  };
  blockingGapCount: number;
}

export interface InventoryOptions {
  target?: BuildTarget;
  /** Live screen names, when a caller has its own route list. Defaults to the declared list. */
  screenNames?: string[];
  /** Live tool ids. Defaults to the tool registry ids (or the manifest when the registry cannot load). */
  toolIds?: string[];
  /** Live skill objects. Defaults to the curated skill library and the installed skill store when available. */
  skills?: Array<{ name: string; needs?: string[]; requiresSecrets?: string[]; platforms?: string[]; source?: string }>;
}

function liveToolIds(): string[] {
  try {
    const registry = require('../services/tools/registry') as { AVAILABLE_TOOLS?: Array<{ id: string }> };
    const ids = (registry.AVAILABLE_TOOLS ?? []).map((tool) => tool.id);
    if (ids.length) return ids;
  } catch { /* fall back to the manifest so the inventory still runs in a pure Node audit */ }
  return declaredToolIds();
}

function liveSkills(supplied?: InventoryOptions['skills']): Array<{ name: string; needs?: string[]; requiresSecrets?: string[]; platforms?: string[]; source?: string }> {
  if (supplied) return supplied;
  const out: Array<{ name: string; needs?: string[]; requiresSecrets?: string[]; platforms?: string[]; source?: string }> = [];
  try {
    const library = require('../skills/library') as { SKILL_LIBRARY?: Array<{ name: string; needs?: string[]; requiresSecrets?: string[]; platforms?: string[]; source?: string }> };
    out.push(...(library.SKILL_LIBRARY ?? []));
  } catch { /* library unavailable */ }
  try {
    const store = require('../skills/skillsStore') as { useSkillsStore?: { getState: () => { skills?: Array<{ name: string; needs?: string[]; requiresSecrets?: string[]; platforms?: string[]; source?: string }> } } };
    const installed = store.useSkillsStore?.getState().skills ?? [];
    out.push(...installed);
  } catch { /* installed skills unavailable */ }
  return out;
}

function availabilityByTarget(toolId: string): Record<BuildTarget, boolean> {
  const manifest = toolManifest(toolId);
  if (!manifest) return { android: false, web: false, windows: false };
  const operations = manifest.operations;
  const check = (target: BuildTarget) => operations.length > 0 && operations.every((operation) => {
    // Lazy require avoids a module cycle with featureSupport in pure audit loaders.
    const capabilities = require('./capabilities') as typeof import('./capabilities');
    return capabilities.capabilityFor(operation, target).status === 'available';
  });
  return { android: check('android'), web: check('web'), windows: check('windows') };
}

/** Build the exact source inventory and compare it with the manifests. Pure and deterministic. */
export function buildRuntimeInventory(options: InventoryOptions = {}): RuntimeInventory {
  const screenNames = options.screenNames ?? declaredScreenNames();
  const declaredScreens = new Set(declaredScreenNames());
  const unknownScreenOps: Array<{ screen: string; operation: string }> = [];
  const unknownDependencies: UnknownDependencyGap[] = [];
  const screens: InventoryScreen[] = screenNames.map((name) => {
    const req = screenRequirement(name);
    const operations = req ? [...req.operations] : [];
    const optional = req ? [...(req.optional ?? [])] : [];
    for (const operation of [...operations, ...optional]) {
      if (!OPERATION_IDS.includes(operation as never)) unknownScreenOps.push({ screen: name, operation });
    }
    const actions = Object.keys(declaredActionsFor(name)).sort().map((id) => {
      const requirement = actionRequirementFor(name, id);
      const dependencies = [...(requirement?.dependencies ?? [])];
      for (const dependency of [...dependencies, ...(requirement?.optional ?? [])]) {
        if (!Object.prototype.hasOwnProperty.call(DEPENDENCY_NODES, dependency)) {
          unknownDependencies.push({ screen: name, action: id, dependency });
        }
      }
      return { id, dependencies, declared: !!requirement };
    });
    return { name, declared: declaredScreens.has(name), operations, optional, actions };
  });

  const listedScreens = new Set(screenNames);
  const missingScreens = declaredScreenNames().filter((name) => !listedScreens.has(name));
  const undeclaredScreens = screenNames.filter((name) => !declaredScreens.has(name));
  const screensMissingActions = declaredScreenNames().filter((name) => screenRequirement(name) && declaredActionIds(name).length === 0);
  const openOnlyScreens = declaredScreenNames().filter((name) => {
    const ids = declaredActionIds(name);
    return ids.length === 1 && ids[0] === 'open';
  });

  const actualTools = options.toolIds ?? liveToolIds();
  const declaredSet = new Set(declaredToolIds());
  const unknownToolOps: Array<{ tool: string; operation: string }> = [];
  const toolsWithoutRuntimeAdapter: string[] = [];
  const tools: InventoryTool[] = actualTools.map((id) => {
    const manifest = toolManifest(id);
    if (manifest) {
      for (const operation of manifest.operations) {
        if (!OPERATION_IDS.includes(operation)) unknownToolOps.push({ tool: id, operation });
      }
      if (!ADAPTER_IDS.includes(manifest.runtime?.id)) toolsWithoutRuntimeAdapter.push(id);
    }
    return {
      id, declared: isToolDeclared(id), operations: manifest ? [...manifest.operations] : [],
      adapter: manifest?.runtime?.id ?? null, dependencyIds: toolDependencyIds(id),
      availableOn: availabilityByTarget(id),
    };
  });
  const actualToolSet = new Set(actualTools);
  const declaredToolsNotInApp = [...declaredSet].filter((id) => !actualToolSet.has(id));

  const skills = liveSkills(options.skills).map((skill) => {
    const needs = [...(skill.needs ?? [])];
    const requiresSecrets = [...(skill.requiresSecrets ?? [])];
    const platforms = [...(skill.platforms ?? [])];
    return {
      name: skill.name, needs, requiresSecrets, platforms,
      instructionOnly: needs.length === 0 && requiresSecrets.length === 0,
      recipeOnly: needs.length > 0 || requiresSecrets.length > 0,
      ...(skill.source ? { source: skill.source } : {}),
    };
  });
  const seenNames = new Set<string>();
  const duplicateSkillNames = new Set<string>();
  for (const skill of skills) {
    if (seenNames.has(skill.name)) duplicateSkillNames.add(skill.name);
    seenNames.add(skill.name);
  }

  const gaps = {
    undeclaredScreens,
    screensNotInventoried: missingScreens,
    screensMissingActions,
    openOnlyScreens,
    unknownScreenOperations: unknownScreenOps,
    unknownDependencies,
    undeclaredTools: actualTools.filter((id) => !isToolDeclared(id)),
    declaredToolsNotInApp,
    unknownToolOperations: unknownToolOps,
    toolsWithoutRuntimeAdapter,
    duplicateSkillNames: [...duplicateSkillNames].sort(),
    skillsMissingSource: skills.filter((skill) => !skill.source).map((skill) => skill.name),
    recipeOnlySkills: skills.filter((skill) => skill.recipeOnly).map((skill) => skill.name),
  };
  const blockingGapCount = undeclaredScreens.length + missingScreens.length + screensMissingActions.length
    + unknownScreenOps.length + unknownDependencies.length + gaps.undeclaredTools.length
    + gaps.declaredToolsNotInApp.length + unknownToolOps.length + toolsWithoutRuntimeAdapter.length
    + duplicateSkillNames.size;

  return { targets: ['android', 'web', 'windows'], screens, tools, skills, gaps, blockingGapCount };
}

/**
 * Probe every declared action on every declared screen with a prepared context. Used by acceptance tests to find
 * actions that can never be ready on a target, and to prove the action graph fails closed on unknown ids.
 */
export function probeDeclaredActions(context: DependencyContext): Array<{
  screen: string; action: string; status: string; ready: boolean; reason: string;
}> {
  const rows: Array<{ screen: string; action: string; status: string; ready: boolean; reason: string }> = [];
  for (const screen of declaredScreenNames()) {
    for (const action of declaredActionIds(screen)) {
      const result = resolveAction(screen, action, context);
      rows.push({ screen, action, status: result.status, ready: result.ready, reason: result.reason });
    }
  }
  return rows;
}
