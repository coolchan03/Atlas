let sessionOnlyDiagnostics = false;
let scopedSessionOnlyDiagnostics = 0;

/** Prevent the global persistent logger from retaining messages while private work is active. */
export function setSessionOnlyDiagnostics(active: boolean): void {
  sessionOnlyDiagnostics = active;
}

export function omitSessionOnlyDiagnostics(): boolean {
  return sessionOnlyDiagnostics || scopedSessionOnlyDiagnostics > 0;
}

/** A nested private operation (such as work in steps or image generation) can safely release its own scope. */
export function enterSessionOnlyDiagnostics(): () => void {
  scopedSessionOnlyDiagnostics += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    scopedSessionOnlyDiagnostics = Math.max(0, scopedSessionOnlyDiagnostics - 1);
  };
}
