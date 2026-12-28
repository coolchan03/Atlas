import {
  addWorkflowSource, composeWorkflowInput, MAX_WORKFLOW_SOURCES, MAX_WORKFLOW_SOURCE_CHARS, MAX_WORKFLOW_TOTAL_CHARS,
  removeWorkflowSource, workflowInputChars, type WorkflowSource,
} from '../../../src/workflows/sources';

const source = (id: string, over: Partial<WorkflowSource> = {}): WorkflowSource => ({
  id, kind: 'file', name: `${id}.txt`, text: `text of ${id}`, ...over,
});

describe('workflow source attachments', () => {
  it('adds several sources together, trimming and naming them', () => {
    const one = addWorkflowSource([], source('resume', { name: '  Resume.pdf ', text: '  RESUME  ' }));
    const two = addWorkflowSource(one, source('posting'));
    const three = addWorkflowSource(two, source('note', { kind: 'recording', name: '' }));
    expect(three.map((item) => [item.name, item.text])).toEqual([
      ['Resume.pdf', 'RESUME'], ['posting.txt', 'text of posting'], ['Source', 'text of note'],
    ]);
    expect(workflowInputChars(' my instructions ', three)).toBe('my instructions'.length + three.reduce((n, item) => n + item.text.length, 0));
  });

  it('rejects empty sources, too many sources, and oversized text', () => {
    expect(() => addWorkflowSource([], source('empty', { text: '   ' }))).toThrow(/No readable text/);
    const many = Array.from({ length: MAX_WORKFLOW_SOURCES }, (_, i) => source(`s${i}`));
    expect(() => addWorkflowSource(many, source('extra'))).toThrow(/up to 6 sources/);
    expect(() => addWorkflowSource([], source('huge', { text: 'x'.repeat(MAX_WORKFLOW_SOURCE_CHARS + 1) }))).toThrow(/longer than/);
    const almostFull = [{ ...source('big'), text: 'x'.repeat(MAX_WORKFLOW_TOTAL_CHARS - 10) }];
    expect(() => addWorkflowSource(almostFull, source('over', { text: 'y'.repeat(20) }))).toThrow(/together are longer/);
  });

  it('removes one source and keeps the others', () => {
    const list = [source('resume'), source('posting'), source('note')];
    expect(removeWorkflowSource(list, 'posting').map((item) => item.id)).toEqual(['resume', 'note']);
    expect(removeWorkflowSource(list, 'missing')).toHaveLength(3);
  });

  it('keeps typed instructions separate from sources, but passes one source alone as-is for parser jobs', () => {
    const resume = source('resume', { name: 'Resume.pdf', text: 'RESUME-TEXT' });
    const posting = source('posting', { name: 'Posting.txt', kind: 'shared', text: 'POSTING-TEXT' });
    expect(composeWorkflowInput('  Type this  ', [])).toBe('Type this');
    expect(composeWorkflowInput('', [resume])).toBe('RESUME-TEXT');
    const composed = composeWorkflowInput('Tailor my resume.', [resume, posting]);
    expect(composed).toBe('INSTRUCTIONS:\nTailor my resume.\n\nSOURCE 1 (Resume.pdf, file):\nRESUME-TEXT\n\nSOURCE 2 (Posting.txt, shared):\nPOSTING-TEXT');
    expect(composed.indexOf('INSTRUCTIONS:')).toBeLessThan(composed.indexOf('SOURCE 1'));
  });
});
