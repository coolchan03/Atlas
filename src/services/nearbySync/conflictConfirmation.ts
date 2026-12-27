/**
 * Confirmation rules and plain copy for sync conflict choices. Bulk choices always ask first. A single choice asks
 * when it removes or replaces a copy; "Keep both" keeps every version and does not ask.
 */
import type { ConflictChoice } from './conflicts';

export type ResolutionAction = ConflictChoice | 'restore' | 'dismiss';
export type ResolutionScope = 'single' | 'bulk';

export function requiresConfirmation(scope: ResolutionScope, action: ResolutionAction): boolean {
  if (scope === 'bulk') {
    return action === 'original' || action === 'fork' || action === 'both' || action === 'restore' || action === 'dismiss';
  }
  return action === 'original' || action === 'fork' || action === 'dismiss' || action === 'restore';
}

export interface ConfirmationCopy {
  title: string;
  message: string;
  confirmText: string;
  destructive: boolean;
}

export interface ConfirmationInput {
  scope: ResolutionScope;
  action: ResolutionAction;
  label?: string;
  hasOriginal?: boolean;
}

function bulkCopy(action: ResolutionAction): ConfirmationCopy {
  if (action === 'original') {
    return {
      title: 'Keep all originals?',
      message: 'Every copy marked "sync conflict" is removed. The original versions stay as they are.',
      confirmText: 'Keep originals',
      destructive: true,
    };
  }
  if (action === 'fork') {
    return {
      title: 'Use all copies?',
      message: 'Every copy marked "sync conflict" replaces its original version.',
      confirmText: 'Use copies',
      destructive: true,
    };
  }
  if (action === 'both') {
    return {
      title: 'Keep both for all?',
      message: 'Every copy gets its plain name back and stays beside the original.',
      confirmText: 'Keep both',
      destructive: false,
    };
  }
  if (action === 'restore') {
    return {
      title: 'Put all versions back?',
      message: 'Each version from the other device is kept here instead, so you can switch back one by one.',
      confirmText: 'Put all back',
      destructive: false,
    };
  }
  return {
    title: 'Dismiss all replaced versions?',
    message: 'These kept copies are removed. The versions now on this phone stay as they are.',
    confirmText: 'Dismiss all',
    destructive: true,
  };
}

function singleCopy(action: ResolutionAction, label: string, hasOriginal: boolean): ConfirmationCopy {
  if (action === 'original') {
    return {
      title: 'Keep the original?',
      message: `The copy "${label} (sync conflict)" is removed. The original stays as it is.`,
      confirmText: 'Keep original',
      destructive: true,
    };
  }
  if (action === 'fork') {
    return {
      title: hasOriginal ? 'Use the copy instead?' : 'Keep the copy?',
      message: hasOriginal
        ? `The copy named "${label} (sync conflict)" replaces the original "${label}".`
        : `The copy named "${label} (sync conflict)" gets its plain name back.`,
      confirmText: hasOriginal ? 'Use copy' : 'Keep copy',
      destructive: true,
    };
  }
  if (action === 'both') {
    return {
      title: 'Keep both versions?',
      message: `The copy of "${label}" gets a plain name and stays beside the original.`,
      confirmText: 'Keep both',
      destructive: false,
    };
  }
  if (action === 'restore') {
    return {
      title: 'Put this version back?',
      message: 'The version from the other device is kept here instead, so you can switch back.',
      confirmText: 'Put back',
      destructive: false,
    };
  }
  return {
    title: 'Dismiss this replaced version?',
    message: `The kept copy of ${label} is removed. The version now on this phone stays as it is.`,
    confirmText: 'Dismiss',
    destructive: true,
  };
}

/** Alert title, message, confirm button and danger style for one conflict choice. */
export function confirmationFor(input: ConfirmationInput): ConfirmationCopy {
  if (input.scope === 'bulk') return bulkCopy(input.action);
  return singleCopy(input.action, input.label || 'this item', input.hasOriginal !== false);
}
