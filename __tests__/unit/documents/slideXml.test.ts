import { editSlides } from '../../../src/documents/slideXml';

const S1 = '<p:sld><a:p><a:r><a:t>Quarterly plan</a:t></a:r></a:p><a:p><a:r><a:t>Revenue &amp; costs</a:t></a:r></a:p></p:sld>';
const S2 = '<p:sld><a:p><a:r><a:t xml:space="preserve">Next quarter we grow</a:t></a:r></a:p><a:p><a:r><a:t>plan</a:t></a:r></a:p></p:sld>';
const FILES = { '/t/ppt/slides/slide1.xml': S1, '/t/ppt/slides/slide2.xml': S2 };

describe('editing slide text', () => {
  it('replaces text that appears once, escapes it, and leaves the rest of the slide alone', () => {
    const out = editSlides(FILES, [{ old: 'Revenue & costs', new: 'Revenue <and> costs' }]);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.files['/t/ppt/slides/slide1.xml']).toContain('<a:t>Revenue &lt;and&gt; costs</a:t>');
      expect(out.files['/t/ppt/slides/slide1.xml']).toContain('<a:t>Quarterly plan</a:t>');
      expect(out.files['/t/ppt/slides/slide2.xml']).toBe(S2);
    }
  });

  it('keeps the attributes of a text run and replaces inside it', () => {
    const out = editSlides(FILES, [{ old: 'we grow', new: 'we hire' }]);
    expect(out.ok && out.files['/t/ppt/slides/slide2.xml']).toContain('<a:t xml:space="preserve">Next quarter we hire</a:t>');
  });

  it('stops with a reason, changing nothing, when text is missing, repeated or empty', () => {
    expect(editSlides(FILES, [{ old: 'Quarterly plan', new: 'x' }, { old: 'gone', new: 'y' }])).toEqual({ ok: false, reason: expect.stringContaining('Edit 2 did not match any slide or notes text') });
    expect(editSlides(FILES, [{ old: 'plan', new: 'x' }])).toEqual({ ok: false, reason: expect.stringContaining('Edit 1 matched 2 places') });
    expect(editSlides(FILES, [{ old: '', new: 'x' }])).toEqual({ ok: false, reason: 'Edit 1 has no old text.' });
    expect(editSlides(FILES, [])).toEqual({ ok: false, reason: 'No edits were given.' });
  });

  it('treats a dollar sign in the new text as plain text', () => {
    const out = editSlides(FILES, [{ old: 'Quarterly plan', new: 'Cost $& $1 total' }]);
    expect(out.ok && out.files['/t/ppt/slides/slide1.xml']).toContain('Cost $&amp; $1 total');
  });
});
