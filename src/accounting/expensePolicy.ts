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
