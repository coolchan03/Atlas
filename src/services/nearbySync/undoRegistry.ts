/** Undo-delete notification hook so trash does not import the sync service. */
export type ForgetDeletionKind = 'projects' | 'agents' | 'conversations';
type ForgetDeletion = (kind: ForgetDeletionKind, id: string) => void;
let handler: ForgetDeletion | undefined;
export function registerForgetDeletion(fn: ForgetDeletion): void { handler = fn; }
export function forgetDeletion(kind: ForgetDeletionKind, id: string): void { handler?.(kind, id); }
