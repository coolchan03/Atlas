/**
 * Whether a live camera call is running for a conversation. This is a leaf module with no imports, so no import cycle can hand a caller a
 * half-loaded copy of it. The camera session registers its answer when it loads; until then no camera is active, which is the true answer
 * for a session that has not started one. Callers depend on this function, not on the session module.
 */
type Check = (conversationId: string) => boolean;
let check: Check = (_conversationId: string) => false;

export const registerLiveCameraCheck = (fn: Check): void => { check = fn; };
export const liveCameraActive = (conversationId: string): boolean => check(conversationId);
