import { redactForSharing } from '../utils/explainError';

/** Activity details are plain, short and redacted before they enter the local log. */
export function redactSpaceDetails(value: unknown): string {
  return redactForSharing(String(value ?? '')).replace(/\s+/g, ' ').trim().slice(0, 400);
}

export function redactAuditText(value: string): string {
  return redactForSharing(value);
}
