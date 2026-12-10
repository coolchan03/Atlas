/**
 * Reviewer step for roles: after a step produces a result, a second turn checks that result against the goal. A task counts
 * as done only when the reviewer approves. A rejected result is a failed try, so the queue retries it up to the attempt limit.
 * Pure: the prompt and the reply parsing are here; the step executor sends the prompt (roleStep.ts).
 */

export type ReviewVerdict = { approved: true } | { approved: false; reason: string };

export function reviewPrompt(goal: string, result: string): string {
  return [
    'Check whether the result below fully does what the goal asks. Use no tools.',
    'Reply with the single word APPROVED if it does.',
    'Otherwise reply with REVISE: and one sentence saying what is missing or wrong.',
    '',
    `Goal: ${goal}`,
    '',
    `Result: ${result}`,
  ].join('\n');
}

/** Reads the reviewer's reply. Anything that is not a clear APPROVED is treated as not approved, so an unclear reply never passes. */
export function parseReviewVerdict(reply: string): ReviewVerdict {
  const text = reply.trim();
  if (/^APPROVED\b/i.test(text)) return { approved: true };
  const revise = /^REVISE:?\s*([\s\S]*)$/i.exec(text);
  if (revise) return { approved: false, reason: revise[1].trim() || 'The reviewer asked for changes.' };
  return { approved: false, reason: 'The reviewer did not approve the result.' };
}
