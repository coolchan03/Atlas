import { PDFDocument, StandardFonts } from 'pdf-lib';
import { editPdf, readSteps } from '../../../src/pdfEdit/pdfEdit';

/** A PDF whose pages are 100, 200, 300... points wide, so each page can be told apart after a step. */
async function sample(pages: number): Promise<string> {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= pages; i += 1) doc.addPage([100 * i, 400]);
  return doc.saveAsBase64();
}
const widths = async (b64: string) => (await PDFDocument.load(b64)).getPages().map((p) => p.getWidth());
const none = { find: async () => [], readPdf: async () => sample(1) };

describe('changing a PDF', () => {
  it('reads steps and names the ones it does not know', () => {
    const { steps, unknown } = readSteps([{ op: 'rotate', page: 2 }, { op: 'shred' }, { op: 'remove', pages: [1, '3'] }]);
    expect(steps).toEqual([{ op: 'rotate', pages: [2], degrees: 90 }, { op: 'remove', pages: [1, 3] }]);
    expect(unknown).toEqual(['shred']);
  });

  it('turns, removes, moves, adds and joins pages, in the order given', async () => {
    const out = await editPdf(await sample(3), [
      { op: 'rotate', pages: [1], degrees: 90 },
      { op: 'move', order: [3, 1, 2] },
      { op: 'remove', pages: [3] },
      { op: 'add_page', after: 1 },
      { op: 'join', file: 'other.pdf' },
    ], none);
    expect(await widths(out.base64)).toEqual([300, 300, 100, 100]);
    const doc = await PDFDocument.load(out.base64);
    expect(doc.getPage(2).getRotation().angle).toBe(90);
    expect(out.done).toEqual(['turned page 1', 'put the pages in the order 3, 1, 2', 'removed page 3', 'added a blank page after page 1', 'joined on 1 page from other.pdf']);
  });

  it('stops with a plain reason, and changes nothing, on a bad step', async () => {
    const pdf = await sample(2);
    await expect(editPdf(pdf, [{ op: 'remove', pages: [5] }], none)).rejects.toThrow('There is no page 5');
    await expect(editPdf(pdf, [{ op: 'remove', pages: [1, 2] }], none)).rejects.toThrow('every page');
    await expect(editPdf(pdf, [{ op: 'move', order: [1] }], none)).rejects.toThrow('list every page once');
    await expect(editPdf(pdf, [{ op: 'rotate', pages: [1], degrees: 45 }], none)).rejects.toThrow('90, 180 or 270');
    await expect(editPdf(pdf, [{ op: 'add_text', page: 1, text: '你好' }], none)).rejects.toThrow('standard PDF fonts');
    await expect(editPdf(pdf, [{ op: 'change_text', old: 'x', new: 'y' }], { ...none, find: async () => [{ left: 1, right: 2, bottom: 1, top: 2, fontSize: 9 }] })).rejects.toThrow('is in 2 places');
  });

  it('writes new text on a page', async () => {
    const out = await editPdf(await sample(1), [{ op: 'add_text', page: 1, text: 'Approved', position: 'top right', size: 14 }], none);
    expect(out.done).toEqual(['added text on page 1']);
    expect(out.base64.length).toBeGreaterThan((await sample(1)).length);
  });

  it('changes words found once, and refuses when they are missing or repeated', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 400]);
    page.drawText('Total due: 40', { x: 50, y: 300, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
    const pdf = await doc.saveAsBase64();
    const find = jest.fn(async (_page: number, text: string) => (text === '40' ? [{ left: 113, right: 126, bottom: 298, top: 311, fontSize: 12 }] : text === 'Total' ? [{ left: 1, right: 2, bottom: 1, top: 2, fontSize: 12 }, { left: 1, right: 2, bottom: 1, top: 2, fontSize: 12 }] : []));
    const changed = await editPdf(pdf, [{ op: 'change_text', old: '40', new: '45' }], { find, readPdf: none.readPdf });
    expect(changed.done).toEqual(['changed "40" on page 1']);
    expect(changed.changedWords).toBe(true);
    await expect(editPdf(pdf, [{ op: 'change_text', old: '99', new: '1' }], { find, readPdf: none.readPdf })).rejects.toThrow('was not found');
    await expect(editPdf(pdf, [{ op: 'change_text', old: 'Total', new: 'Sum' }], { find, readPdf: none.readPdf })).rejects.toThrow('is in 2 places');
  });
});
