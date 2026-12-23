/** In-memory mark that a chat already planned a big task. Leaf module, so workPlan and bigTaskPlan do not cycle. */
const planned = new Set<string>();
export function markPlanned(conversationId: string | undefined): void { if (conversationId) planned.add(conversationId); }
export function isMarkedPlanned(conversationId: string): boolean { return planned.has(conversationId); }
