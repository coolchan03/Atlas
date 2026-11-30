import { NOTES_PROMPT_CHARS, projectNotesContext, projectNotesInstruction } from '../../src/services/projectNotes';

describe('project notes', () => {
  it('tells a project chat to save lasting facts without being asked, and a plain chat nothing', () => {
    const note = projectNotesInstruction(true, ['update_project_document']);
    expect(note).toMatch(/Project notes/);
    expect(note).toMatch(/without being asked/);
    expect(projectNotesInstruction(false, ['update_project_document'])).toBe('');
    expect(projectNotesInstruction(true, ['calculator'])).toBe('');
  });
  it('puts the saved notes in front of the model, newest kept when long, nothing when empty', () => {
    expect(projectNotesContext('')).toBe('');
    expect(projectNotesContext('2026-11-30 The business is Bright Path Tutoring.')).toMatch(/Bright Path Tutoring/);
    const long = `OLD ${'x'.repeat(NOTES_PROMPT_CHARS)} NEWEST`;
    const shown = projectNotesContext(long);
    expect(shown).toMatch(/NEWEST/);
    expect(shown).not.toMatch(/OLD/);
  });
});
