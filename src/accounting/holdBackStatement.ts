/**
 * A long attached statement is not pasted into the message when the person asks to convert it. The phone reads
 * about 18 tokens a second, so a long statement took over five minutes to read before anything happened. The
 * statement_to_csv tool reads the file with code instead, so the model gets a short note that says so.
 */
import type { MediaAttachment } from '../types';

/** Longer than this and a statement is held back. A one-page statement still goes in whole. */
export const HOLD_BACK_CHARS = 8000;

const CONVERT_ASK = /\b(statements?|csv|convert|transactions?|reconcile)\b/i;

export function holdBackNote(doc: MediaAttachment): string {
  const name = doc.fileName || 'document';
  const reference = doc.id ? `; attachment reference: ${doc.id}` : '';
  const chars = (doc.textContent ?? '').length;
  return `\n\n---\n📄 **Attached Document: ${name}** (${chars.toLocaleString('en-US')} characters${reference}, not pasted here so it does not take minutes to read). Call the statement_to_csv tool to read it; the app reads the file with code and returns the transaction count and the balance check.\n---`;
}

/** What goes into the message for one attached document: its text, or a short note when it is a long statement being converted. */
export function documentForMessage(doc: MediaAttachment, message: string): string {
  const text = doc.textContent ?? '';
  if (text.length > HOLD_BACK_CHARS && CONVERT_ASK.test(message)) return holdBackNote(doc);
  return `\n\n---\n📄 **Attached Document: ${doc.fileName || 'document'}** (attachment reference: ${doc.id})\n\`\`\`\n${text}\n\`\`\`\n---`;
}
