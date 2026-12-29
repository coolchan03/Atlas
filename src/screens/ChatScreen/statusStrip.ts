/**
 * One compact status for the work above the composer. It uses only real state from the chat and live
 * progress store: no invented percentages and no generic "Working" when a real stage is known. Pure.
 */
export interface ChatStageInput {
  /** True while the reply in this chat is paused by the pause control. */
  paused?: boolean;
  compacting?: boolean;
  /** Real Deep Research status text, when research is running. */
  researchStatus?: string | null;
  imageGenerating?: boolean;
  /** Real image status text from the image service, such as "Enhancing prompt with AI…". */
  imageStatus?: string | null;
  modelLoading?: boolean;
  modelName?: string | null;
  classifying?: boolean;
  thinking?: boolean;
  streaming?: boolean;
  /** Characters of answer or reasoning that have arrived for the reply. */
  streamingChars?: number;
  /** True when the reply belongs to this conversation. */
  generating?: boolean;
  /** Tokens the model on this device has produced this turn, including ones the chat does not show. */
  replyTokens?: number;
  /** The file being written by a tool call that is still streaming. */
  writingFile?: string | null;
  /** Live run state for this chat, when the tool loop reports one. */
  liveRunning?: boolean;
  livePhase?: string | null;
  liveDetail?: string | null;
  liveStepText?: string | null;
  liveStepDetail?: string | null;
  /** Real long-run activity line, when a long run is active for this chat. */
  longRunActivity?: string | null;
}

export interface ChatStage {
  /** Stable stage kind, used to announce a transition once. */
  key: string;
  label: string;
  detail?: string;
}

const clean = (value: string | null | undefined): string | undefined => {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  return text || undefined;
};

/** A plain size for what has been written so far. A token is about three quarters of a word. */
const wordsSoFar = (tokens: number | undefined): string | undefined =>
  tokens && tokens > 0 ? `about ${Math.max(1, Math.round(tokens * 0.75))} words so far` : undefined;

/** A file being written, or text that is produced but not shown yet, is real progress and is named as such. */
function hiddenWritingStage(input: ChatStageInput): ChatStage | null {
  if (!input.generating || clean(input.liveStepText)) return null;
  const file = clean(input.writingFile);
  if (file) return { key: 'writing-file', label: `Writing ${file}`, detail: wordsSoFar(input.replyTokens) };
  if (!input.streamingChars && input.replyTokens) return { key: 'working', label: 'Working on the reply', detail: wordsSoFar(input.replyTokens) };
  return null;
}

function replyStage(input: ChatStageInput): ChatStage | null {
  if (input.thinking) return { key: 'thinking', label: 'Thinking' };
  if (!input.generating && !input.streaming) return null;
  return (input.streamingChars ?? 0) > 0 ? { key: 'generating', label: 'Generating' } : { key: 'preparing', label: 'Preparing reply' };
}

/** The one stage to show above the composer, or null when nothing is running. */
export function selectChatStage(input: ChatStageInput): ChatStage | null {
  if (input.paused) {
    return { key: 'paused', label: 'Paused', detail: 'Tap Resume to continue the reply.' };
  }
  if (input.compacting) {
    return { key: 'compacting', label: 'Compacting chat' };
  }
  const research = clean(input.researchStatus);
  if (research) {
    return { key: 'research', label: research };
  }
  if (input.imageGenerating) {
    return { key: 'image', label: 'Making image', detail: clean(input.imageStatus) };
  }
  const writing = hiddenWritingStage(input);
  if (writing) return writing;
  if (input.liveRunning) {
    const stepText = clean(input.liveStepText);
    const phase = clean(input.livePhase);
    const runDetail = clean(input.liveDetail);
    const stepDetail = clean(input.liveStepDetail);
    const label = stepText || phase || runDetail;
    if (label) {
      const detail = stepDetail || (runDetail && runDetail !== label ? runDetail : undefined);
      return { key: 'live', label, detail };
    }
  }
  if (input.modelLoading) {
    return { key: 'loading-model', label: 'Loading model', detail: clean(input.modelName) };
  }
  if (input.classifying) {
    return { key: 'classifying', label: 'Reading your message' };
  }
  const replying = replyStage(input);
  if (replying) return replying;
  const longRun = clean(input.longRunActivity);
  if (longRun) {
    return { key: 'long-run', label: longRun };
  }
  return null;
}

/** The live run's current step for the compact status (running step first, then the run's phase). */
export function liveStageText(run?: {
  endedAt?: number;
  phase?: string;
  detail?: string;
  steps: Array<{ outcome: string; text: string; detail?: string; parent?: string }>;
} | null): { liveRunning: boolean; livePhase?: string; liveDetail?: string; liveStepText?: string; liveStepDetail?: string } {
  if (!run || run.endedAt) return { liveRunning: false };
  const running = run.steps.filter((step) => step.outcome === 'running');
  // A nested step (a coding job's own step) is more specific than its outer tool call.
  const step = running.find((entry) => entry.parent) ?? running[0];
  return {
    liveRunning: true,
    livePhase: run.phase,
    liveDetail: run.detail,
    liveStepText: step?.text,
    liveStepDetail: step?.detail,
  };
}
