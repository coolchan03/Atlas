/**
 * What the model is told about documents attached to a chat.
 *
 * The stored user message keeps only what the person typed; a document's extracted text lives on the attachment.
 * The turn that carries the attachment gets the text appended (appendAttachmentText). Later turns would otherwise
 * lose it: without the document tool the model could no longer see a file it had just discussed, and it would
 * answer from memory of a summary that is not in its context. withEarlierDocuments puts that text back, newest
 * first, within a share of the context window, and labels anything left out so the model does not claim to see it.
 */
import type { MediaAttachment, Message } from '../../types';
import { documentForMessage } from '../../accounting/holdBackStatement';
import { hasReadableText } from '../documentService';

/** Share of the context window (in characters, about 4 per token) that earlier documents may take. */
export const EARLIER_DOCUMENTS_SHARE = 0.25;

const documentName = (doc: MediaAttachment): string => (doc.fileName || 'document').replace(/[\r\n]/g, ' ').slice(0, 160);
const referenceOf = (doc: MediaAttachment): string => (doc.id ? `attachment reference: ${doc.id}` : 'no attachment reference');

/** The note sent instead of document text when nothing readable was extracted, so the model never thinks it read the file. */
export function unreadableDocumentNote(doc: MediaAttachment): string {
  return `\n\n---\n📄 **Attached Document: ${documentName(doc)}** (${referenceOf(doc)})\n[No readable text could be extracted from this file, so its contents are not available to you. Tell the user you could not read it. Do not describe or summarize it.]\n---`;
}

/** The current turn's text plus every attached document: its text, a hold-back note for a long statement, or the unreadable note. */
export function appendAttachmentText(text: string, attachments?: MediaAttachment[]): string {
  if (!attachments) return text;
  return attachments
    .filter(a => a.type === 'document')
    .reduce((acc, doc) => `${acc}${hasReadableText(doc.textContent) ? documentForMessage(doc, text) : unreadableDocumentNote(doc)}`, text);
}

function excerptOf(doc: MediaAttachment, room: number): string {
  const text = doc.textContent ?? '';
  const shown = text.slice(0, Math.max(0, room));
  const total = text.length.toLocaleString('en-US');
  if (!shown.trim()) {
    return `\n\n---\n📄 **Attached Document: ${documentName(doc)}** (${referenceOf(doc)}, attached earlier in this chat)\n[Its text is not included in this turn because the conversation is too long to fit it. Do not answer from memory of it; ask the user to attach it again or to turn on Files so you can read it.]\n---`;
  }
  return `\n\n---\n📄 **Attached Document: ${documentName(doc)}** (${referenceOf(doc)}, attached earlier in this chat; only the first ${shown.length.toLocaleString('en-US')} of ${total} characters fit in this turn)\n\`\`\`\n${shown}\n\`\`\`\n[The rest of this document is not in your context. Say so if the answer may be in the part not shown.]\n---`;
}

/**
 * Earlier user turns with their documents put back, newest first, within budgetChars in total. The newest message is
 * left alone (its documents are added by appendAttachmentText). Messages are copied, never changed in place.
 */
export function withEarlierDocuments(messages: Message[], budgetChars: number): Message[] {
  let remaining = Math.max(0, Math.floor(budgetChars));
  const out = [...messages];
  for (let i = out.length - 2; i >= 0; i--) {
    const message = out[i];
    const docs = message.role === 'user' ? (message.attachments ?? []).filter(a => a.type === 'document') : [];
    if (!docs.length) continue;
    let added = '';
    for (const doc of docs) {
      if (!hasReadableText(doc.textContent)) { added += unreadableDocumentNote(doc); continue; }
      const whole = documentForMessage(doc, message.content ?? '');
      if (whole.length <= remaining) {
        added += whole;
        remaining -= whole.length;
      } else {
        const part = excerptOf(doc, remaining - 600);
        added += part;
        remaining = Math.max(0, remaining - part.length);
      }
    }
    out[i] = { ...message, content: `${message.content ?? ''}${added}` };
  }
  return out;
}
