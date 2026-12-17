import { editedCopyReviewMessage } from '../../../src/documents/editApproval';

describe('edited copy review preview', () => {
  it('shows the source path, copy behavior, and proposed changes', () => {
    const message = editedCopyReviewMessage('/docs/lease.docx', ['Replace “Pets: no” with “Pets: cats only”']);
    expect(message).toContain('/docs/lease.docx');
    expect(message).toContain('original will stay unchanged');
    expect(message).toContain('separate edited copy');
    expect(message).toContain('Pets: cats only');
  });

  it('bounds long edits and the number of displayed changes', () => {
    const message = editedCopyReviewMessage('/docs/book.docx', Array.from({ length: 30 }, (_, i) => `${i}: ${'x'.repeat(1000)}`));
    expect(message.length).toBeLessThanOrEqual(5000);
    expect(message).toContain('and 18 more changes');
  });
});
