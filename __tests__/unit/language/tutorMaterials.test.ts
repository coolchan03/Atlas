/** Tutor materials: saving to the language project, validation, removal and the prompt tails. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  TUTOR_MATERIALS_STORAGE_KEY, addTutorMaterial, cleanTutorMaterialText, initialTutorMaterialsState, removeTutorMaterial,
  tutorMaterialDocName, tutorMaterialTitle, tutorMaterialsContext, useTutorMaterials, validateTutorMaterialText,
} from '../../../src/language/tutorMaterials';
import { LANGUAGE_PROJECT_ID, isGeneratedTutorPrompt, tutorPrompt } from '../../../src/language/tutor';

jest.mock('../../../src/services/rag', () => ({
  ragService: { saveProjectNote: jest.fn(), deleteDocument: jest.fn() },
}));

const rag = () => require('../../../src/services/rag').ragService as { saveProjectNote: jest.Mock; deleteDocument: jest.Mock };
const NOTES = 'La familia es importante. Mi madre cocina paella los domingos. Practico español con mis amigos cada semana.';

beforeEach(async () => {
  await AsyncStorage.clear();
  useTutorMaterials.setState(initialTutorMaterialsState());
  rag().saveProjectNote.mockReset();
  rag().deleteDocument.mockReset();
});

describe('tutor material helpers', () => {
  it('validates and cleans text, and builds a simple title from the title, file name or text', () => {
    expect(cleanTutorMaterialText('  Hola   amigo\r\n\r\nQue tal  ')).toBe('Hola amigo\n\nQue tal');
    expect(validateTutorMaterialText('')).toBe('Add some text first.');
    expect(validateTutorMaterialText('Hi')).toContain('too short');
    expect(validateTutorMaterialText(NOTES)).toBeNull();
    expect(tutorMaterialTitle({ title: '  My   notes ', text: NOTES })).toBe('My notes');
    expect(tutorMaterialTitle({ sourceName: 'Spanish_notes-1.pdf', text: NOTES })).toBe('Spanish notes 1');
    expect(tutorMaterialTitle({ sourceName: 'Pasted notes', text: NOTES })).toMatch(/^La familia/);
    expect(tutorMaterialTitle({ sourceName: 'Pasted notes', text: '' })).toBe('My notes');
    expect(tutorMaterialDocName('Family / words')).toBe('Tutor material - Family words');
  });

  it('saves to the Learn a language project document and lists the material locally', async () => {
    rag().saveProjectNote.mockResolvedValueOnce(77);
    const result = await addTutorMaterial({ sourceName: 'Spanish notes.pdf', text: NOTES });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.material).toMatchObject({
      title: 'Spanish notes', sourceName: 'Spanish notes.pdf', text: NOTES, docId: 77,
    });
    expect(rag().saveProjectNote).toHaveBeenCalledWith({
      projectId: LANGUAGE_PROJECT_ID, name: 'Tutor material - Spanish notes', text: NOTES, mode: 'replace',
    });
    expect(useTutorMaterials.getState().materials).toHaveLength(1);
    expect(useTutorMaterials.getState().materials[0].id).toBe(result.material.id);
  });

  it('keeps duplicate titles separate and does not keep a material when the project save fails', async () => {
    rag().saveProjectNote.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const first = await addTutorMaterial({ title: 'Notes', text: NOTES });
    const second = await addTutorMaterial({ title: 'Notes', text: `${NOTES} Más práctica.` });
    expect(first.ok && second.ok).toBe(true);
    expect(useTutorMaterials.getState().materials.map((item) => item.title)).toEqual(['Notes', 'Notes (2)']);

    rag().saveProjectNote.mockRejectedValueOnce(new Error('disk full'));
    const failed = await addTutorMaterial({ title: 'Third', text: NOTES });
    expect(failed).toEqual({ ok: false, error: 'Atlantis could not save this material for your tutor. disk full' });
    expect(useTutorMaterials.getState().materials).toHaveLength(2);
  });

  it('returns plain errors for empty or too-short text before saving', async () => {
    expect(await addTutorMaterial({ text: ' ' })).toEqual({ ok: false, error: 'Add some text first.' });
    expect(await addTutorMaterial({ text: 'Hi' })).toEqual({ ok: false, error: 'That text is too short. Add more words so your tutor has something to use.' });
    expect(rag().saveProjectNote).not.toHaveBeenCalled();
  });

  it('removes the project document, or keeps the material and explains when the delete fails', async () => {
    rag().saveProjectNote.mockResolvedValueOnce(55);
    const added = await addTutorMaterial({ title: 'Family', text: NOTES });
    if (!added.ok) throw new Error('add failed');
    rag().deleteDocument.mockResolvedValueOnce(undefined);
    await expect(removeTutorMaterial(added.material.id)).resolves.toEqual({ ok: true });
    expect(rag().deleteDocument).toHaveBeenCalledWith(55);
    expect(useTutorMaterials.getState().materials).toHaveLength(0);

    rag().saveProjectNote.mockResolvedValueOnce(56);
    const again = await addTutorMaterial({ title: 'Family', text: NOTES });
    if (!again.ok) throw new Error('add failed');
    rag().deleteDocument.mockRejectedValueOnce(new Error('locked'));
    const failed = await removeTutorMaterial(again.material.id);
    expect(failed).toEqual({ ok: false, error: 'Atlantis could not remove this material from the tutor project. locked' });
    expect(useTutorMaterials.getState().materials).toHaveLength(1);
    await expect(removeTutorMaterial('missing')).resolves.toEqual({ ok: true });
  });

  it('prepares bounded study-material context for the in-lesson tutor', () => {
    const materials = [
      { id: 'a', title: 'Family', sourceName: 'Notes', text: NOTES, docId: 1, createdAt: 1 },
      { id: 'b', title: 'Food', sourceName: 'Notes', text: 'Paella y tapas son comida española.', docId: 2, createdAt: 2 },
    ];
    expect(tutorMaterialsContext([])).toBe('');
    const full = tutorMaterialsContext(materials);
    expect(full).toContain('STUDY MATERIALS');
    expect(full).toContain('MATERIAL: Family');
    expect(full).toContain('La familia es importante');
    expect(full).toContain('MATERIAL: Food');
    const short = tutorMaterialsContext(materials, 120);
    expect(short.length).toBeLessThanOrEqual(130);
    expect(short).toContain('Family');
  });

  it('builds and recognises tutor prompts with and without material titles, and leaves user prompts alone', () => {
    const base = tutorPrompt('Spanish');
    const leveled = tutorPrompt('Spanish', 1);
    const withMaterials = tutorPrompt('Spanish', 1, ['Family', 'Food']);
    expect(withMaterials).toContain('patient Spanish tutor');
    expect(withMaterials).toContain('Study materials added to this project: Family; Food');
    expect(isGeneratedTutorPrompt(base)).toBe(true);
    expect(isGeneratedTutorPrompt(leveled)).toBe(true);
    expect(isGeneratedTutorPrompt(withMaterials)).toBe(true);
    expect(isGeneratedTutorPrompt(tutorPrompt('French', 2, ['Travel']))).toBe(true);
    expect(isGeneratedTutorPrompt(`${base}\n- My own rule.`)).toBe(false);
    expect(isGeneratedTutorPrompt('You are my own tutor.')).toBe(false);
  });

  it('persists the material list under its own storage key', async () => {
    rag().saveProjectNote.mockResolvedValueOnce(9);
    const added = await addTutorMaterial({ title: 'Saved', text: NOTES });
    expect(added.ok).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const raw = await AsyncStorage.getItem(TUTOR_MATERIALS_STORAGE_KEY);
    expect(raw).toContain('Saved');
    expect(JSON.parse(raw!).state.materials[0]).toMatchObject({ title: 'Saved', docId: 9 });
  });
});
