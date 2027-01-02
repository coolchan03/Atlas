import { PDF_TOOL_SPECS, runWritePdfTool } from '../../../src/services/pdf/pdfTool';
import * as exporter from '../../../src/services/pdf/pdfExport';
import * as share from '../../../src/utils/shareItem';

describe('write_pdf tool', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is declared with a required title and content', () => {
    const [spec] = PDF_TOOL_SPECS;
    expect(spec.name).toBe('write_pdf');
    expect(spec.parameters.title.required).toBe(true);
    expect(spec.parameters.content.required).toBe(true);
  });

  it('writes the PDF in the layout asked for, offers it to share, and reports the path', async () => {
    const write = jest.spyOn(exporter, 'writePdf').mockResolvedValue('/cache/Deck.pdf');
    const offer = jest.spyOn(share, 'shareItem').mockResolvedValue(true);
    const reply = await runWritePdfTool({ title: 'Deck', content: '# Deck', layout: 'slides' });
    expect(write).toHaveBeenCalledWith('Deck', '# Deck', 'slides');
    expect(offer).toHaveBeenCalledWith({ title: 'Deck', file: '/cache/Deck.pdf' });
    expect(reply).toContain('/cache/Deck.pdf');
  });

  it('uses the document layout unless slides is asked for', async () => {
    const write = jest.spyOn(exporter, 'writePdf').mockResolvedValue('/cache/R.pdf');
    jest.spyOn(share, 'shareItem').mockResolvedValue(true);
    await runWritePdfTool({ title: 'Resume', content: '# Me', layout: 'landscape-ish' });
    expect(write).toHaveBeenCalledWith('Resume', '# Me', 'document');
  });

  it('refuses a call with no title or no content', async () => {
    await expect(runWritePdfTool({ content: 'x' })).rejects.toThrow('Missing required parameter: title');
    await expect(runWritePdfTool({ title: 'T', content: '  ' })).rejects.toThrow('Missing required parameter: content');
  });

  it('saves at a chosen path without offering a cache share', async () => {
    const write = jest.spyOn(exporter, 'writePdf').mockResolvedValue('/work/Report.pdf');
    const offer = jest.spyOn(share, 'shareItem').mockResolvedValue(true);
    const reply = await runWritePdfTool({ title: 'Report', content: '# R' }, { targetPath: '/work/Report.pdf' });
    expect(write).toHaveBeenCalledWith('Report', '# R', 'document', { targetPath: '/work/Report.pdf' });
    expect(offer).not.toHaveBeenCalled();
    expect(reply).toBe('Saved the PDF "Report" (document layout) at /work/Report.pdf.');
  });

  it('does not claim the PDF was shared when sharing fails', async () => {
    jest.spyOn(exporter, 'writePdf').mockResolvedValue('/cache/Report.pdf');
    jest.spyOn(share, 'shareItem').mockRejectedValue(new Error('no share target'));
    const reply = await runWritePdfTool({ title: 'Report', content: '# R' });
    expect(reply).toContain('Open it from its folder to share it.');
    expect(reply).not.toContain('offered to share');
  });
});
