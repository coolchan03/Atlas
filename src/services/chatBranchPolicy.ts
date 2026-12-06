import type { Conversation, Message } from '../types';

interface BranchIds { id: string; messageId: () => string; now: string }
export function isBranchableText(m: Message): boolean {
  return (m.role === 'user' || m.role === 'assistant') && !m.isSystemInfo && !m.isStreaming && !m.isThinking && !m.toolCalls?.length && typeof m.content === 'string' && !!m.content.trim();
}
/** Copy visible text, not files, live tool calls, audio, or a stale compaction summary. */
export function makeTextBranch(source: Conversation, through: string, ids: BranchIds): Conversation {
  const index = source.messages.findIndex(m => m.id === through);
  const target = source.messages[index];
  if (!target || !isBranchableText(target)) throw new Error('Choose a completed text message to branch from.');
  const messages = source.messages.slice(0, index + 1).filter(isBranchableText).map(m => ({
    id: ids.messageId(), role: m.role, content: m.content, timestamp: m.timestamp,
  }));
  return {
    id: ids.id, title: `Branch: ${source.title}`.slice(0, 160), titleAuto: false,
    modelId: source.modelId, projectId: source.projectId, agentId: source.agentId,
    instructions: source.instructions, tonePreset: source.tonePreset, voiceProfileId: source.voiceProfileId,
    enabledTools: source.enabledTools ? [...source.enabledTools] : undefined,
    isPrivate: !!source.isPrivate, createdAt: ids.now, updatedAt: ids.now, messages,
    branchOrigin: { conversationId: source.id, messageId: target.id, copiedMessageId: messages[messages.length - 1].id, role: target.role as 'user' | 'assistant' },
  };
}
export interface ComparedAnswer { text: string; model: string; title: string }
export interface BranchComparison { prompt: string; original: ComparedAnswer; alternative: ComparedAnswer }
function answerAfter(conv: Conversation, index: number): ComparedAnswer | null {
  let answer: Message | undefined;
  for (const m of conv.messages.slice(index + 1)) {
    if (m.role === 'user') break;
    if (m.role === 'assistant' && isBranchableText(m) && !m.attachments?.length) answer = m;
  }
  return answer ? { text: answer.content, model: answer.generationMeta?.modelName ?? 'Model not recorded', title: conv.title } : null;
}
function matchingQuestion(a: Message, b: Message): boolean {
  return a.role === 'user' && b.role === 'user' && a.content === b.content && isBranchableText(a) && isBranchableText(b) && !a.attachments?.length && !b.attachments?.length;
}
/** Only compare two completed answers to an unchanged, identical text question in the same privacy scope. */
export function compareTextBranch(branch: Conversation, original: Conversation): BranchComparison | null {
  const origin = branch.branchOrigin;
  if (!origin || origin.role !== 'user' || origin.conversationId !== original.id) return null;
  if (branch.projectId !== original.projectId || !!branch.isPrivate !== !!original.isPrivate) return null;
  const from = original.messages.findIndex(m => m.id === origin.messageId);
  const to = branch.messages.findIndex(m => m.id === origin.copiedMessageId);
  const question = original.messages[from], copy = branch.messages[to];
  if (!question || !copy || !matchingQuestion(question, copy)) return null;
  const originalAnswer = answerAfter(original, from), alternative = answerAfter(branch, to);
  return originalAnswer && alternative ? { prompt: question.content, original: originalAnswer, alternative } : null;
}
