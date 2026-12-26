/**
 * Which screens work on each build (audit F22). Availability comes from the explicit capability registry in
 * capabilities.ts and the checked-in declaration for every screen in screenManifest.ts. A screen with no
 * declaration is unavailable, so a new screen cannot expose platform-only work on a build that cannot run it.
 * The hub, navigation, Tools library, search palette, Settings and sensors grid all read this same answer.
 *
 * Levels:
 * - 'full'    works on this build.
 * - 'partial' shown: the core works, some parts need setup first (the screen says which).
 * - 'none'    hidden from menus and refused at execution.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import {
  capabilityFor, type AvailabilityStatus, type BuildTarget, type OperationId, type SupportLevel,
} from './capabilities';
import { screenRequirement } from './screenManifest';
import { declaredActionsFor } from './actionManifest';
import { availabilityRevision, notifyAvailabilityChanged, subscribeAvailability } from './availabilityEvents';

export type { BuildTarget, OperationId, SupportLevel, AvailabilityStatus } from './capabilities';
export { BUILD_TARGETS, CAPABILITY_MATRIX, OPERATION_IDS, capabilityFor, capabilityStatus, operationAvailable, unavailableOperations } from './capabilities';
export { CORE_SCREENS, SCREEN_MANIFEST, declaredScreenNames, screenRequirement } from './screenManifest';
export { notifyAvailabilityChanged };

export interface OperationAvailability {
  operation: OperationId;
  required: boolean;
  status: AvailabilityStatus;
  reason: string;
  action: string;
}

export interface FeatureAvailability {
  screen: string;
  target: BuildTarget;
  /** False when the screen is missing from the checked-in manifest. */
  declared: boolean;
  level: SupportLevel;
  status: AvailabilityStatus;
  /** True when the screen is shown on this build. */
  available: boolean;
  reason: string;
  action: string;
  /** Action ids declared for this screen, including the generated `open` action (audit A01). */
  actions: string[];
  /** Required operations that are not available now. */
  missing: OperationAvailability[];
  /** Optional operations that are not available now, plus the screen note. */
  notes: OperationAvailability[];
  allOperations: OperationAvailability[];
}

/** The Windows app is the web build inside the desktop shell, which exposes `atlasHost`. */
export function currentTarget(): BuildTarget {
  // Desktop web shims intentionally report Android for Android-first native APIs. The Electron bridge
  // identifies Windows more specifically and must take precedence over that shim value. In a plain browser,
  // the web shim also reports Android, so a real document marks the web build.
  if ((globalThis as { atlasHost?: unknown }).atlasHost) return 'windows';
  if (Platform.OS === 'web') return 'web';
  if (typeof (globalThis as { document?: unknown }).document !== 'undefined') return 'web';
  return 'android';
}

const availabilityCache = new Map<string, FeatureAvailability>();

function requirementList(screen: string, target: BuildTarget): OperationAvailability[] {
  const requirement = screenRequirement(screen);
  if (!requirement) return [];
  const describe = (operation: OperationId, required: boolean): OperationAvailability => {
    const cap = capabilityFor(operation, target);
    return { operation, required, status: cap.status, reason: cap.reason, action: cap.action };
  };
  return [
    ...requirement.operations.map((operation) => describe(operation, true)),
    ...(requirement.optional ?? []).map((operation) => describe(operation, false)),
  ];
}

function undeclaredAvailability(screen: string, target: BuildTarget): FeatureAvailability {
  return {
    screen, target, declared: false, level: 'none', status: 'unavailable', available: false,
    reason: `The screen "${screen}" is not declared in the capability registry.`,
    action: 'Declare its required operations in screenManifest.ts.',
    actions: [], missing: [], notes: [], allOperations: [],
  };
}

function computeAvailability(screen: string, target: BuildTarget): FeatureAvailability {
  const requirement = screenRequirement(screen);
  if (!requirement) return undeclaredAvailability(screen, target);
  const actions = Object.keys(declaredActionsFor(screen));
  const allOperations = requirementList(screen, target);
  const required = allOperations.filter((entry) => entry.required);
  const missing = required.filter((entry) => entry.status !== 'available');
  const notes = allOperations.filter((entry) => !entry.required && entry.status !== 'available');
  const firstUnavailable = missing.find((entry) => entry.status === 'unavailable');
  const firstSetup = missing.find((entry) => entry.status === 'needs-setup');
  if (firstUnavailable) {
    return {
      screen, target, declared: true, level: 'none', status: 'unavailable', available: false,
      reason: firstUnavailable.reason, action: firstUnavailable.action, actions, missing, notes, allOperations,
    };
  }
  if (firstSetup) {
    return {
      screen, target, declared: true, level: 'partial', status: 'needs-setup', available: true,
      reason: firstSetup.reason, action: firstSetup.action, actions, missing, notes, allOperations,
    };
  }
  return {
    screen, target, declared: true, level: 'full', status: 'available', available: true,
    reason: requirement.note ?? 'Works on this build.', action: '', actions, missing, notes, allOperations,
  };
}

/** Full availability details for one screen on one build. Undeclared screens fail closed. */
export function featureAvailability(screen: string, target: BuildTarget = currentTarget()): FeatureAvailability {
  const key = `${target}:${screen}`;
  const cached = availabilityCache.get(key);
  if (cached) return cached;
  const built = computeAvailability(screen, target);
  availabilityCache.set(key, built);
  return built;
}

export function supportLevel(screen: string, target: BuildTarget = currentTarget()): SupportLevel {
  return featureAvailability(screen, target).level;
}

/** False when this build hides the screen from menus or refuses to open it. */
export function isScreenShown(screen: string, target: BuildTarget = currentTarget()): boolean {
  return featureAvailability(screen, target).level !== 'none';
}

/**
 * Reactive screen availability for navigation and hubs. It re-renders when a runtime probe or permission, model or
 * key change calls notifyAvailabilityChanged(). Action-level readiness is available from actionReadiness.ts.
 */
export function useFeatureAvailability(screen: string, target: BuildTarget = currentTarget()): FeatureAvailability {
  useSyncExternalStore(subscribeAvailability, availabilityRevision, availabilityRevision);
  return featureAvailability(screen, target);
}

/** Drops the entries whose screen this build hides. `key` reads the screen name from an entry. */
export function shownOnly<T>(items: T[], key: (item: T) => string | undefined, target: BuildTarget = currentTarget()): T[] {
  return items.filter((item) => { const screen = key(item); return !screen || isScreenShown(screen, target); });
}

/** The badge for a model that runs on an accelerator. Only Android has an NPU, so the Windows app says GPU (device feedback row 22). */
export function acceleratorBadge(target: BuildTarget = currentTarget()): string {
  return target === 'android' ? 'NPU/GPU' : 'GPU';
}
