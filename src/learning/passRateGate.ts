/**
 * Measure before trusting: checks each role's graded pass rate against its threshold. Pure. A role with too few
 * graded checks is "insufficient" rather than passing, so a small sample never earns trust.
 */
export interface RoleResults { role: string; passed: number; total: number }
export interface RoleGate { role: string; passRate: number | null; status: 'pass' | 'fail' | 'insufficient' }

export function passRateGates(
  results: readonly RoleResults[],
  threshold: number,
  minChecks: number,
): RoleGate[] {
  if (threshold < 0 || threshold > 1) throw new Error('The threshold must be between 0 and 1.');
  return results.map((r) => {
    if (r.total < minChecks || r.total === 0) return { role: r.role, passRate: null, status: 'insufficient' };
    const passRate = r.passed / r.total;
    return { role: r.role, passRate, status: passRate >= threshold ? 'pass' : 'fail' };
  });
}
