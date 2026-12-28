/** Decides if a blank chat may be removed when the person leaves the chat screen. */
export function shouldDeleteEmptyChatOnLeave(input: {
  hasMessages: boolean;
  streaming: boolean;
  waiting: boolean;
  hasDraft: boolean;
  composeOpen: boolean;
}): boolean {
  if (input.composeOpen) return false;
  if (input.hasMessages || input.streaming || input.waiting || input.hasDraft) return false;
  return true;
}
