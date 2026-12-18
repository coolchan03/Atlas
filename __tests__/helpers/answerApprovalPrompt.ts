/** Waits for a gated tool call to show its approval prompt, then answers it the way the person would. */
export async function answerApprovalPrompt(decision: 'once' | 'chat' | 'deny'): Promise<void> {
  // Read at call time: a harness may reset the module registry, so a top-level import is not the instance the tool uses.
  const approvals = require('../../src/services/tools/toolApprovalRequests');
  for (let attempt = 0; attempt < 2000; attempt++) {
    const [first] = approvals.useToolApprovalRequests.getState().pending;
    if (first) {
      approvals.answerToolApproval(first.id, decision);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('No approval prompt appeared for the tool call.');
}
