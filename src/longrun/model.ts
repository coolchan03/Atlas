/**
 * One model call. A server model chosen for chat writes the run when there is one (askModel tries it first and falls back to the phone);
 * otherwise the phone's model writes it with a length cap. Both already go through the background job queue, so a chat reply the person
 * asks for in the middle goes first: this must not queue again (a job waiting on its own queue never starts).
 */
export const model = (system: string, user: string, label: string): Promise<string> => {
  const engine = require('../study/engine');
  return require('../study/remoteAsk').remoteActive() ? engine.askModel(system, user) : engine.askShaped(system, user, { label, maxTokens: 700 });
};
