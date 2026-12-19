import { installNativeBoundary } from '../../harness/nativeBoundary';
import { approveEditedCopy } from '../../harness/approveEditedCopy';

const SLIDE = '<p:sld><a:p><a:r><a:t>Launch date</a:t></a:r></a:p><a:p><a:r><a:t>March 3</a:t></a:r></a:p></p:sld>';
const archive = (files: Record<string, string>) => JSON.stringify({ files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString('base64')])) });
const unpack = (raw: string): Record<string, string> => Object.fromEntries(Object.entries(JSON.parse(raw).files as Record<string, string>).map(([k, v]) => [k, Buffer.from(v, 'base64').toString('utf8')]));

describe('edit a PowerPoint deck', () => {
  afterEach(() => jest.restoreAllMocks());

  it('changes the words in a copy, keeps the other parts, and leaves the original as it was', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { editPresentation } = require('../../../src/documents/presentationEdit');
    const original = `${RNFS.DocumentDirectoryPath}/launch.pptx`;
    await RNFS.writeFile(original, archive({ 'ppt/slides/slide1.xml': SLIDE, 'ppt/slideLayouts/slideLayout1.xml': '<layout/>' }), 'utf8');

    const prompts = approveEditedCopy();
    const reply: string = await editPresentation(original, [{ old: 'March 3', new: 'April 14' }]);
    expect(prompts[0].message).toContain('Replace “March 3” with “April 14”');
    expect(reply).toContain('Changed 1 piece of slide or notes text');
    expect(reply).toContain('launch (edited).pptx');

    const copy = unpack(await RNFS.readFile(`${RNFS.DocumentDirectoryPath}/launch (edited).pptx`, 'utf8'));
    expect(copy['ppt/slides/slide1.xml']).toContain('<a:t>April 14</a:t>');
    expect(copy['ppt/slides/slide1.xml']).toContain('<a:t>Launch date</a:t>');
    expect(copy['ppt/slideLayouts/slideLayout1.xml']).toBe('<layout/>');
    expect(unpack(await RNFS.readFile(original, 'utf8'))['ppt/slides/slide1.xml']).toBe(SLIDE);
  });

  it('saves nothing and says why when the text is not on a slide, or the file is not a deck', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { editPresentation } = require('../../../src/documents/presentationEdit');
    const original = `${RNFS.DocumentDirectoryPath}/launch.pptx`;
    await RNFS.writeFile(original, archive({ 'ppt/slides/slide1.xml': SLIDE }), 'utf8');

    expect(await editPresentation(original, [{ old: 'June', new: 'July' }])).toMatch(/Nothing was changed\. Edit 1 did not match/);
    expect(await editPresentation(`${RNFS.DocumentDirectoryPath}/a.docx`, [{ old: 'a', new: 'b' }])).toMatch(/Only PowerPoint/);
    expect(await RNFS.exists(`${RNFS.DocumentDirectoryPath}/launch (edited).pptx`)).toBe(false);
  });

  it('changes text in the speaker notes and leaves the slides alone', async () => {
    installNativeBoundary({ fs: true });
    const RNFS = require('react-native-fs');
    const { editPresentation } = require('../../../src/documents/presentationEdit');
    const original = `${RNFS.DocumentDirectoryPath}/launch.pptx`;
    const NOTES = '<p:notes><a:p><a:r><a:t>Say hi first</a:t></a:r></a:p><a:p><a:r><a:t>Then show the demo</a:t></a:r></a:p></p:notes>';
    await RNFS.writeFile(original, archive({ 'ppt/slides/slide1.xml': SLIDE, 'ppt/notesSlides/notesSlide1.xml': NOTES }), 'utf8');

    approveEditedCopy();
    const reply: string = await editPresentation(original, [{ old: 'Then show the demo', new: 'Then show the price' }]);
    expect(reply).toContain('Changed 1 piece of slide or notes text');

    const copy = unpack(await RNFS.readFile(`${RNFS.DocumentDirectoryPath}/launch (edited).pptx`, 'utf8'));
    expect(copy['ppt/notesSlides/notesSlide1.xml']).toContain('<a:t>Then show the price</a:t>');
    expect(copy['ppt/notesSlides/notesSlide1.xml']).toContain('<a:t>Say hi first</a:t>');
    expect(copy['ppt/slides/slide1.xml']).toBe(SLIDE);
    expect(unpack(await RNFS.readFile(original, 'utf8'))['ppt/notesSlides/notesSlide1.xml']).toBe(NOTES);
  });
});
