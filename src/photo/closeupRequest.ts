/** A model's request for a second, closer photo with the torch on. */
export interface CloseupRequest {
  reason: string;
  torch: true;
}

/** Reads the args of a `request_closeup` tool call. Returns null when they are unusable. */
export function parseCloseupRequest(args: unknown): CloseupRequest | null {
  const reason = typeof (args as any)?.reason === 'string' ? (args as any).reason.trim().slice(0, 200) : '';
  if (!reason) return null;
  return { reason, torch: true };
}

/** The prompt the user sees before the second shot is taken. */
export function closeupPrompt(req: CloseupRequest): string {
  return `Take a second photo with the torch on: ${req.reason}`;
}

/** Sends the first and second shot together, in order. */
export function buildPairMessage(firstUri: string, secondUri: string, question: string): { text: string; images: string[] } {
  return { text: `${question}\n\nFirst photo, then a closeup with the torch on.`, images: [firstUri, secondUri] };
}
