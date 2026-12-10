export interface Expense { id: string; amount: number; hasReceipt: boolean }
export interface ExpensePolicy { receiptRequiredAbove: number }
export interface PolicyFlag { id: string; reason: 'missing-receipt' }

/** Flags against the user's own rules. Nothing is blocked; the user decides. */
export function checkExpense(expense: Expense, policy: ExpensePolicy): PolicyFlag[] {
  const flags: PolicyFlag[] = [];
  if (!expense.hasReceipt && expense.amount > policy.receiptRequiredAbove) {
    flags.push({id: expense.id, reason: 'missing-receipt'});
  }
  return flags;
}

export interface ContractorPayment { contractorId: string; date: string; amount: number }
export interface ContractorFlag { contractorId: string; total: number }

/** Contractors whose payments in the year reach the reporting threshold. Amounts in cents. */
export function contractorThresholdFlags(payments: ContractorPayment[], year: string, threshold: number): ContractorFlag[] {
  const totals = new Map<string, number>();
  for (const p of payments) {
    if (!p.date.startsWith(`${year}-`)) continue;
    totals.set(p.contractorId, (totals.get(p.contractorId) ?? 0) + p.amount);
  }
  return [...totals].filter(([, total]) => total >= threshold).map(([contractorId, total]) => ({contractorId, total}));
}
