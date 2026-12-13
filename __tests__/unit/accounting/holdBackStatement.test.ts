import { documentForMessage, HOLD_BACK_CHARS } from '../../../src/accounting/holdBackStatement';

const doc = (chars: number) => ({ id: 'a', type: 'document' as const, uri: 'file:///s.pdf', fileName: 's.pdf', textContent: 'x'.repeat(chars) });

describe('long statements are not pasted into the message', () => {
  it('holds back a long statement when asked to convert it, with a note that names the tool', () => {
    const out = documentForMessage(doc(HOLD_BACK_CHARS + 1), '/convert bank statements to csv');
    expect(out).toContain('statement_to_csv');
    expect(out).not.toContain('xxxxxxxxxx');
  });
  it('pastes a short statement and any long document that is not a conversion', () => {
    expect(documentForMessage(doc(500), 'convert this statement')).toContain('xxxxxxxxxx');
    expect(documentForMessage(doc(HOLD_BACK_CHARS + 1), 'summarize this chapter')).toContain('xxxxxxxxxx');
  });
});
