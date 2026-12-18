import { answerToolApproval, useToolApprovalRequests, type ToolApprovalDecision } from '../../src/services/tools/toolApprovalRequests';

/** Waits for a gated tool call to show its approval prompt, then answers it the way the person would. */
export async function answerApprovalPrompt(decision: ToolApprovalDecision): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const [first] = useToolApprovalRequests.getState().pending;
    if (first) {
      answerToolApproval(first.id, decision);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('No approval prompt appeared for the tool call.');
}
