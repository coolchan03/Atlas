/**
 * Guarded navigation (audit A01). Menu visibility uses the static recursive readiness check; a press re-checks the
 * screen's open action with live runtime facts before it navigates. Undeclared or blocked screens never open and show
 * the missing setup in plain words. A statically ready screen navigates at once, without waiting for a probe.
 */
import { useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { navigationRef } from '../utils/navigationRef';
import { navigationReadiness, probeNavigationReadiness, type NavigationReadiness } from '../platform/actionReadiness';
import { availabilityRevision, subscribeAvailability } from '../platform/availabilityEvents';
import { currentTarget, type BuildTarget } from '../platform/featureSupport';

export interface GuardOptions {
  target?: BuildTarget;
  /** Called instead of Alert when navigation is refused. Useful for screens that show an inline notice. */
  onBlocked?: (message: string) => void;
}

/** Re-render a menu when a runtime probe, permission, model or key changes. */
export function useNavigationAvailability(): number {
  return useSyncExternalStore(subscribeAvailability, availabilityRevision, availabilityRevision);
}

/** True when the menu may show this destination. Undeclared screens fail closed. */
export function menuScreenReady(screen: string, target: BuildTarget = currentTarget()): boolean {
  return navigationReadiness(screen, target).allowed;
}

export function blockedNavigationMessage(screen: string, readiness: NavigationReadiness): string {
  const next = readiness.setup ? ` ${readiness.setup}` : '';
  return readiness.reason
    ? `${readiness.reason}${next}`
    : `The ${screen} screen is not available on this build.${next}`;
}

/** Show the same plain missing-setup message for a refused destination press. */
export function showNavigationBlocked(screen: string, readiness: NavigationReadiness, onBlocked?: (message: string) => void): string {
  const message = blockedNavigationMessage(screen, readiness);
  if (onBlocked) onBlocked(message);
  else Alert.alert(`Cannot open ${screen}`, message);
  return message;
}

/** Run one destination press only after its recursive readiness check passes. */
export async function pressGuarded(screen: string, open: () => void, options: GuardOptions = {}): Promise<boolean> {
  const target = options.target ?? currentTarget();
  const declared = navigationReadiness(screen, target);
  if (!declared.allowed) {
    showNavigationBlocked(screen, declared, options.onBlocked);
    return false;
  }
  if (declared.openAction.ready) {
    open();
    return true;
  }
  let live = declared;
  try {
    live = await probeNavigationReadiness(screen, target);
  } catch {
    // Keep the conservative static result when a probe throws.
  }
  if (!live.allowed) {
    showNavigationBlocked(screen, live, options.onBlocked);
    return false;
  }
  open();
  return true;
}

/** Navigate to one root-stack screen with the live guard. */
export async function navigateGuarded(screen: string, params?: object, options: GuardOptions = {}): Promise<boolean> {
  if (!navigationRef.isReady()) return false;
  const nav = navigationRef as { navigate: (name: any, value?: object) => void };
  return pressGuarded(screen, () => (params === undefined ? nav.navigate(screen) : nav.navigate(screen, params)), options);
}

/** Navigate to one tab inside Main, guarded by that tab screen's own readiness. */
export async function navigateTabGuarded(tab: string, options: GuardOptions = {}): Promise<boolean> {
  if (!navigationRef.isReady()) return false;
  return pressGuarded(tab, () => (navigationRef as { navigate: (name: any, value?: object) => void }).navigate('Main', { screen: tab }), options);
}

/** Open a root screen or a tab inside Main ('Main' with { screen: tab }). Keeps the two-argument navigate call shape. */
export async function openScreenGuarded(screen: string, params?: object, options: GuardOptions = {}): Promise<boolean> {
  if (!navigationRef.isReady()) return false;
  const nav = navigationRef as { navigate: (name: any, value?: object) => void };
  if (screen === 'Main' && params && typeof (params as { screen?: unknown }).screen === 'string') {
    const tab = (params as { screen: string }).screen;
    return pressGuarded(tab, () => nav.navigate('Main', params), options);
  }
  return pressGuarded(screen, () => nav.navigate(screen, params), options);
}

/** Handle a tab press on the bottom bar. The caller must call event.preventDefault() before this for async checks. */
export function guardTabPress(
  screen: string,
  navigate: () => void,
  event: { preventDefault: () => void },
): void {
  const readiness = navigationReadiness(screen);
  if (readiness.allowed && readiness.openAction.ready) return;
  event.preventDefault();
  if (!readiness.allowed) {
    showNavigationBlocked(screen, readiness);
    return;
  }
  void pressGuarded(screen, navigate);
}
