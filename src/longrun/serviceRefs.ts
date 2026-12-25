/**
 * A small leaf bridge between the tool layer and the Long run service. The tool layer imports this file, and the
 * Long run service registers its start functions when it loads, so the tool list does not pull the engine into a cycle.
 */
export interface LongRunActions {
  projectDocuments: (projectId: string) => Promise<Array<{ name: string; text: string; sourceProjectId: string }>>;
  startLongRun: (instruction: string, docs: Array<{ name: string; text: string; sourceProjectId: string }>) => Promise<{ jobId: string; conversationId: string }>;
}

let actions: LongRunActions | null = null;

export function registerLongRunActions(next: LongRunActions): void { actions = next; }
export function longRunActions(): LongRunActions | null { return actions; }
/** Only for tests: forget the registered actions so one test cannot see another. */
export function _clearLongRunActionsForTesting(): void { actions = null; }
