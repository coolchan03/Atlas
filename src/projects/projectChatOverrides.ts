/**
 * Per-project chat settings that override the app's normal chat settings while a chat in this project is open.
 * A book project can ask for detailed answers and a large reply, even when the person set short answers globally.
 */
export type ProjectAnswerStyle = 'brief' | 'balanced' | 'detailed';
export type ProjectReplyLength = 'auto' | 512 | 1024 | 2048 | 4096 | 8192;

export interface ProjectChatOverrides {
  /** Overrides the global AI style length (Appearance & AI style) for chats in this project. */
  answerStyle?: ProjectAnswerStyle;
  /** Overrides the reply token limit. 'auto' gives each reply as much room as the memory window allows. */
  replyLength?: ProjectReplyLength;
  /** Overrides the model sampling temperature for chats in this project. */
  temperature?: number;
}

/** The automatic reply ceiling: a reply can use up to 40% of the memory window, at most 8192 tokens. */
export const PROJECT_REPLY_AUTO_TOKENS = 8192;

export const PROJECT_ANSWER_STYLE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'default', label: 'Use chat settings' },
  { id: 'brief', label: 'Brief' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'detailed', label: 'Detailed' },
];

export const PROJECT_REPLY_LENGTH_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'default', label: 'Use chat settings' },
  { id: 'auto', label: 'Auto' },
  { id: '512', label: '512' },
  { id: '1024', label: '1K' },
  { id: '2048', label: '2K' },
  { id: '4096', label: '4K' },
  { id: '8192', label: '8K' },
];

export const PROJECT_TEMPERATURE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'default', label: 'Use chat settings' },
  { id: '0.2', label: 'Focused (0.2)' },
  { id: '0.5', label: 'Steady (0.5)' },
  { id: '0.7', label: 'Balanced (0.7)' },
  { id: '0.9', label: 'Creative (0.9)' },
  { id: '1.1', label: 'Very creative (1.1)' },
];

/** The reply token cap a project override asks for, or undefined when the project uses the normal settings. */
export function replyLengthTokens(value: ProjectReplyLength | undefined): number | undefined {
  if (value === undefined) return undefined;
  return value === 'auto' ? PROJECT_REPLY_AUTO_TOKENS : value;
}

/** Keeps only valid override values, so older or hand-edited saved projects never break a reply. */
export function normalizeProjectChatOverrides(input: unknown): ProjectChatOverrides | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const raw = input as Record<string, unknown>;
  const out: ProjectChatOverrides = {};
  if (raw.answerStyle === 'brief' || raw.answerStyle === 'balanced' || raw.answerStyle === 'detailed') out.answerStyle = raw.answerStyle;
  if (raw.replyLength === 'auto' || raw.replyLength === 512 || raw.replyLength === 1024 || raw.replyLength === 2048 || raw.replyLength === 4096 || raw.replyLength === 8192) {
    out.replyLength = raw.replyLength;
  }
  if (typeof raw.temperature === 'number' && Number.isFinite(raw.temperature) && raw.temperature >= 0 && raw.temperature <= 2) {
    out.temperature = raw.temperature;
  }
  return Object.keys(out).length ? out : undefined;
}

export function replyLengthOptionId(value: ProjectReplyLength | undefined): string {
  return value === undefined ? 'default' : String(value);
}

export function replyLengthFromOptionId(id: string): ProjectReplyLength | undefined {
  if (id === 'auto') return 'auto';
  const value = Number(id);
  return value === 512 || value === 1024 || value === 2048 || value === 4096 || value === 8192 ? value : undefined;
}
