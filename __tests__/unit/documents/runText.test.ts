import { addParagraphs, editRuns, segments } from '../../../src/documents/runText';

const W = (body: string) => `<w:document><w:body>${body}</w:body></w:document>`;

describe('text edits that keep the look', () => {
  it('groups runs by paragraph and reads escaped text', () => {
    const segs = segments(W('<w:p><w:r><w:t>A &amp; </w:t></w:r><w:r><w:t>B</w:t></w:r></w:p><w:p><w:r><w:t>C</w:t></w:r></w:p>'), 'word');
    expect(segs.map((s) => s.text)).toEqual(['A & B', 'C']);
  });

  it('replaces across runs, keeping the first run look and the rest of the paragraph', () => {
    const xml = W('<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Hello </w:t></w:r><w:r><w:t>big </w:t></w:r><w:r><w:t>world</w:t></w:r></w:p>');
    const r = editRuns({ f: xml }, 'word', [{ old: 'Hello big', new: 'Hi <you>' }]);
    if (!r.ok) throw new Error(r.reason);
    expect(r.files.f).toContain('<w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Hi &lt;you&gt;</w:t>');
    expect(segments(r.files.f, 'word')[0].text).toBe('Hi <you> world');
  });

  it('does not match across paragraphs, and stops on a repeat', () => {
    const xml = W('<w:p><w:r><w:t>end one</w:t></w:r></w:p><w:p><w:r><w:t>start two one</w:t></w:r></w:p>');
    expect(editRuns({ f: xml }, 'word', [{ old: 'one start', new: 'x' }])).toEqual({ ok: false, reason: expect.stringContaining('did not match') });
    expect(editRuns({ f: xml }, 'word', [{ old: 'one', new: 'x' }])).toEqual({ ok: false, reason: expect.stringContaining('matched 2 places') });
  });

  it('turns a line break in Word text into a Word line break', () => {
    const r = editRuns({ f: W('<w:p><w:r><w:t>a</w:t></w:r></w:p>') }, 'word', [{ old: 'a', new: 'a\nb' }]);
    expect(r.ok && r.files.f).toContain('<w:t xml:space="preserve">a</w:t><w:br/><w:t xml:space="preserve">b</w:t>');
  });

  it('adds a paragraph after another in the same style', () => {
    const xml = W('<w:p><w:pPr><w:pStyle w:val="ListBullet"/></w:pPr><w:r><w:rPr><w:sz w:val="28"/></w:rPr><w:t>Milk</w:t></w:r></w:p><w:p><w:r><w:t>Done</w:t></w:r></w:p>');
    const r = addParagraphs(xml, [{ after: 'Milk', text: 'Eggs\n\nBread' }]);
    if (!r.ok) throw new Error(r.reason);
    expect(segments(r.xml, 'word').map((s) => s.text)).toEqual(['Milk', 'Eggs', 'Bread', 'Done']);
    expect(r.xml.split('<w:pStyle w:val="ListBullet"/>')).toHaveLength(4);
    expect(r.xml.split('<w:sz w:val="28"/>')).toHaveLength(4);
    expect(addParagraphs(xml, [{ after: 'Cheese', text: 'x' }])).toEqual({ ok: false, reason: expect.stringContaining('no paragraph') });
  });

  it('does not copy the section break that ends a section into a new paragraph', () => {
    const xml = W('<w:p><w:pPr><w:jc w:val="center"/><w:sectPr><w:pgSz w:w="12240"/></w:sectPr></w:pPr><w:r><w:t>End of part one</w:t></w:r></w:p>');
    const r = addParagraphs(xml, [{ after: 'End of part one', text: 'Note\u0001' }]);
    if (!r.ok) throw new Error(r.reason);
    expect(r.xml.split('<w:sectPr>')).toHaveLength(2);
    expect(r.xml.split('<w:jc w:val="center"/>')).toHaveLength(3);
    expect(segments(r.xml, 'word').map((s) => s.text)).toEqual(['End of part one', 'Note']);
  });

  it('works on slide runs too', () => {
    const xml = '<p:sld><a:p><a:r><a:rPr b="1"/><a:t>Q3 </a:t></a:r><a:r><a:t>plan</a:t></a:r></a:p></p:sld>';
    const r = editRuns({ s: xml }, 'slide', [{ old: 'Q3 plan', new: 'Q4 plan' }]);
    expect(r.ok && r.files.s).toBe('<p:sld><a:p><a:r><a:rPr b="1"/><a:t>Q4 plan</a:t></a:r><a:r><a:t></a:t></a:r></a:p></p:sld>');
  });
});
