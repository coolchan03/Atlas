import type { MediaAttachment, Message } from '../../../../src/types';
import { appendAttachmentText, unreadableDocumentNote, withEarlierDocuments } from '../../../../src/services/chat/attachmentContext';
import { hasReadableText } from '../../../../src/services/documentService';

const doc = (id: string, textContent: string | undefined, fileName = `${id}.pdf`): MediaAttachment => ({ id, type: 'document', uri: `/docs/attachments/${id}`, fileName, textContent });
const user = (id: string, content: string, attachments?: MediaAttachment[]): Message => ({ id, role: 'user', content, timestamp: 0, attachments } as Message);
const assistant = (id: string, content: string): Message => ({ id, role: 'assistant', content, timestamp: 0 } as Message);

describe('hasReadableText', () => {
  it('treats whitespace and a bare truncation marker as unreadable', () => {
    expect(hasReadableText(undefined)).toBe(false);
    expect(hasReadableText(' \n\t ')).toBe(false);
    expect(hasReadableText('\n\n... [Content truncated due to length]')).toBe(false);
    expect(hasReadableText('Invoice 42')).toBe(true);
  });
});

describe('appendAttachmentText', () => {
  it('appends readable documents and names unreadable ones instead of dropping them', () => {
    const text = appendAttachmentText('summarize these', [doc('a', 'Quarterly revenue rose 4%.', 'report.docx'), doc('b', '   ', 'scan.pdf'), { id: 'img', type: 'image', uri: '/x.png' }]);
    expect(text).toContain('Quarterly revenue rose 4%.');
    expect(text).toContain('report.docx');
    expect(text).toContain('scan.pdf');
    expect(text).toContain('No readable text could be extracted from this file');
    expect(text).not.toContain('/x.png');
  });

  it('returns the text unchanged with no attachments', () => {
    expect(appendAttachmentText('hello')).toBe('hello');
  });
});

describe('withEarlierDocuments', () => {
  it('puts an earlier document back into the turn that carried it and leaves the newest turn alone', () => {
    const messages = [
      user('u1', 'Read this', [doc('d1', 'UNIQUE-EARLIER-SENTENCE-5521 is in the contract.', 'contract.pdf')]),
      assistant('a1', 'I read it.'),
      user('u2', 'What does clause 3 say?'),
    ];
    const out = withEarlierDocuments(messages, 10_000);
    expect(out[0].content).toContain('UNIQUE-EARLIER-SENTENCE-5521');
    expect(out[0].content.startsWith('Read this')).toBe(true);
    expect(out[2]).toBe(messages[2]);
    expect(messages[0].content).toBe('Read this');
  });

  it('gives the newest documents priority and labels a cut or omitted document', () => {
    const old = 'OLD '.repeat(3000);
    const recent = 'RECENT-UNIQUE-77 '.repeat(100);
    const messages = [
      user('u1', 'first', [doc('old', old, 'old.txt')]),
      user('u2', 'second', [doc('new', recent, 'new.txt')]),
      user('u3', 'question'),
    ];
    const out = withEarlierDocuments(messages, recent.length + 1500);
    expect(out[1].content).toContain('RECENT-UNIQUE-77');
    expect(out[0].content).toContain('old.txt');
    expect(out[0].content).not.toContain(old);
    expect(out[0].content).toMatch(/only the first|not included in this turn/);
  });

  it('marks an earlier unreadable document so the model does not claim to have read it', () => {
    const out = withEarlierDocuments([user('u1', 'see file', [doc('s', '')]), user('u2', 'and?')], 10_000);
    expect(out[0].content).toContain(unreadableDocumentNote(doc('s', '')).trim().split('\n')[1]);
  });
});
