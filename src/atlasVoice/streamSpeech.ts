import { useChatStore } from '../stores/chatStore';
import { useUiModeStore } from '../stores/uiModeStore';
import { prepareMessageForSpeech } from '../utils/messageContent';
import { appendSpeechStream, beginSpeechStream, canStreamSpeech, endSpeechStream, stopsSoFar, ttsAvailable } from './tts';
import { loadVoiceForSpeech, restoreSavedVoice } from './neural';
import { profileForConversation, type VoiceProfile } from './profiles';
import { useAtlasVoiceStore } from './store';

/**
 * Call mode speaks a reply sentence by sentence while the AI is still writing it, so the answer starts
 * after the first sentence instead of after the whole reply, like a person on the phone. Without this
 * the voice waited for the full reply, then generated it: a long silence after every question.
 *
 * An agent with a voice of its own (a cloned or chosen voice) streams too: its voice is loaded FIRST, then the stream
 * starts, and the sentences written meanwhile are spoken as soon as it is ready. If that voice cannot be loaded or cannot
 * take streamed text, or the reply is stopped or interrupted, the reply is spoken the old way.
 */
interface Session { /** Empty until the stream has begun (an agent's own voice is loaded before it can begin). */ key: string; replyId: string; sent: number; lastAnswer: string; chain: Promise<unknown>; usable: boolean; /** The person stopped the voice while an agent's voice was still loading: the reply stays unspoken. */ silenced?: boolean; epoch: number; stopVersion: number }

let session: Session | null = null;
let epoch = 0;
const ownsSpeech = (s: Session): boolean => s.epoch === epoch && s.stopVersion === stopsSoFar() && useUiModeStore.getState().interfaceMode === 'audio';
const mayAppend = (s: Session): boolean => ownsSpeech(s) && s.usable && !!s.key && useAtlasVoiceStore.getState().speakingKey === s.key;
/** The chat whose current reply must not be spoken any more (it was interrupted, or cannot be streamed). */
let droppedConversation: string | null = null;

/** Where the complete sentences in `text` end, searching from `from`. */
export function sentenceEnd(text: string, from: number): number {
  const end = /(?:[.!?]+["')\]]*\s+|\n+)/g;
  end.lastIndex = from;
  let cut = from;
  for (let m = end.exec(text); m; m = end.exec(text)) cut = m.index + m[0].length;
  // A long first sentence with commas: start at a comma instead of waiting for its full stop.
  if (cut === from && from === 0 && text.length > 150) {
    const comma = text.lastIndexOf(', ');
    if (comma > 40) return comma + 2;
  }
  return cut;
}

const replyIdFor = (conversationId: string, offset = 0) => {
  const conv = useChatStore.getState().conversations.find((c) => c.id === conversationId);
  return `${conversationId}:${(conv?.messages.length ?? 0) + offset}`;
};

function startSession(replyId: string, profile: VoiceProfile | null): Session | null {
  if (!canStreamSpeech()) return null;
  const s: Session = { key: '', replyId, sent: 0, lastAnswer: '', chain: Promise.resolve(), usable: true, epoch: ++epoch, stopVersion: stopsSoFar() };
  // Restore the right voice before starting native speech. Both voice-loading
  // paths use the same serialized native voice queue.
  const ready = profile
    ? loadVoiceForSpeech(profile.voiceId, profile.sid, { referenceId: profile.referenceId, steps: profile.steps })
    : restoreSavedVoice();
  s.chain = ready.then(async () => {
    if (!ownsSpeech(s)) { s.silenced = true; s.usable = false; return; }
    const begun = beginSpeechStream('stream', profile?.rate);
    if (!begun) { s.usable = false; return; }
    s.key = begun.key;
    s.usable = await begun.started;
  }).catch(() => { s.usable = false; });
  return s;
}

/** Called with the whole answer written so far, on every token while a reply streams. */
export function onStreamToken(answer: string): void {
  if (!ttsAvailable() || useUiModeStore.getState().interfaceMode !== 'audio') return;
  const conversationId = useChatStore.getState().streamingForConversationId;
  if (!conversationId) return;
  const replyId = replyIdFor(conversationId);
  if (droppedConversation === conversationId) return;
  // Invalidate queued work only when the chat itself changed. The message count can shift while the same reply streams
  // (for example when the chat list updates), and that must not start a second stream for the same reply.
  if (session && !session.replyId.startsWith(`${conversationId}:`)) { session = null; epoch++; }
  if (!session) {
    if (!answer.trim()) return;
    session = startSession(replyId, profileForConversation(conversationId));
    if (!session) return; // no native streaming: let the normal whole-reply path speak
  }
  const s = session;
  // Someone stopped the voice (a tap, talking over it, other speech): this reply is not spoken any more.
  if (!ownsSpeech(s) || (s.usable && s.key && useAtlasVoiceStore.getState().speakingKey !== s.key)) { droppedConversation = conversationId; session = null; epoch++; return; }
  s.lastAnswer = answer;
  if (answer.length < s.sent) s.sent = 0; // a new round of the reply started after a tool call
  const cut = sentenceEnd(answer, s.sent);
  if (cut <= s.sent) return;
  const text = prepareMessageForSpeech(answer.slice(s.sent, cut));
  s.sent = cut;
  if (text.trim()) s.chain = s.chain.then(() => { if (mayAppend(s)) appendSpeechStream(text); });
}

/**
 * The reply has finished writing. Returns true when this took care of speaking it (including when it
 * must stay silent because it was interrupted); false when the caller should speak the whole reply.
 */
export function finishStreamSpeech(conversationId: string, speakWhole: () => void): boolean {
  if (droppedConversation === conversationId) { droppedConversation = null; return true; }
  const s = session;
  if (!s || !s.replyId.startsWith(`${conversationId}:`)) return false;
  session = null;
  if (!ownsSpeech(s) || (s.usable && s.key && useAtlasVoiceStore.getState().speakingKey !== s.key)) return true; // interrupted at the very end
  const tail = prepareMessageForSpeech(s.lastAnswer.slice(s.sent));
  s.chain = s.chain.then(() => {
    if (s.silenced || !ownsSpeech(s)) return;
    if (!s.usable) { speakWhole(); return; } // the voice could not take streamed text
    if (!mayAppend(s)) return;
    if (tail.trim()) appendSpeechStream(tail);
    endSpeechStream();
  });
  return true;
}

/** For tests: forget any reply in progress. @public */
export function resetStreamSpeech(): void { session = null; droppedConversation = null; epoch++; }
