let sessionOnlyDiagnostics = false;

/** Prevent the global persistent logger from retaining messages while private work is active. */
export function setSessionOnlyDiagnostics(active: boolean): void {
  sessionOnlyDiagnostics = active;
}

export function omitSessionOnlyDiagnostics(): boolean {
  return sessionOnlyDiagnostics;
}
