import { advance, newSession, notesLimitFor, type Ask } from '../../../src/roundtable/engine';
import { formatById } from '../../../src/roundtable/formats';
import { appendMaterialToNotes, materialBlock, materialTopic, MAX_MATERIAL_CHARS, fitMaterialNotes, MATERIAL_NOTES_LIMIT } from '../../../src/roundtable/materials';

describe('roundtable material helpers', () => {
  it('makes a short topic from a file name', () => {
    expect(materialTopic('cell_notes.pdf')).toBe('cell notes');
    expect(materialTopic('Week-3 - Photosynthesis.docx')).toBe('Week 3 Photosynthesis');
  });

  it('labels material, keeps notes first and shortens very long files', () => {
    const long = `START ${'x'.repeat(MAX_MATERIAL_CHARS + 50)} END`;
    const block = materialBlock('cells.pdf', long);
    expect(block.startsWith('MATERIAL: cells.pdf\nSTART ')).toBe(true);
    expect(block).toContain('[Material shortened.]');
    expect(block).not.toContain(' END');
    const notes = appendMaterialToNotes('My own note.', 'cells.pdf', 'Cells use energy.');
    expect(notes).toBe('My own note.\n\nMATERIAL: cells.pdf\nCells use energy.');
  });
});

describe('roundtable prompt note limits', () => {
  const promptFor = async (formatId: string, notes: string): Promise<string> => {
    const seen: string[] = [];
    const ask: Ask = async (_system, user) => { seen.push(user); return 'A short reply.'; };
    await advance(newSession(formatById(formatId)!, { topic: 'Material test', rounds: 1, notes }), { ask });
    return seen[0] ?? '';
  };

  it('gives document-led formats and Resume Roast more room than a normal format', () => {
    expect(notesLimitFor('class')).toBeGreaterThan(notesLimitFor('debate'));
    expect(notesLimitFor('peer-review')).toBeGreaterThan(notesLimitFor('debate'));
    expect(notesLimitFor('resume-roast')).toBeGreaterThan(notesLimitFor('class'));
  });

  it('keeps the end of class material and Resume Roast context in the prompt but cuts a normal format', async () => {
    const longNotes = `START ${'a'.repeat(4500)} END_MARKER`;
    expect(await promptFor('class', longNotes)).toContain('END_MARKER');
    const roastNotes = `${'ROAST '.repeat(1700)}END_ROAST_MARKER`;
    expect(await promptFor('resume-roast', roastNotes)).toContain('END_ROAST_MARKER');
    expect(await promptFor('debate', longNotes)).not.toContain('END_MARKER');
  });
});

it('shares the room between attached files so the second one is still read', () => {
  const notes = appendMaterialToNotes(appendMaterialToNotes('Mine.', 'a.txt', 'a'.repeat(5000)), 'b.txt', 'b'.repeat(5000));
  const fitted = fitMaterialNotes(notes, MATERIAL_NOTES_LIMIT);
  expect(fitted.length).toBeLessThanOrEqual(MATERIAL_NOTES_LIMIT);
  expect(fitted).toContain('Mine.');
  expect((fitted.match(/a/g) ?? []).length).toBeGreaterThan(3000);
  expect((fitted.match(/b/g) ?? []).length).toBeGreaterThan(3000);
});
