/** Rendered language tutor materials: file import, pasted notes, project context, removal and clear errors. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: {} }),
}));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  keepLocalCopy: jest.fn(),
  types: { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', plainText: 'text/plain' },
  isErrorWithCode: (e: any) => !!e?.code,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../../src/services/documentService', () => ({
  documentService: { processDocumentFromPath: jest.fn() },
}));
jest.mock('../../../src/services/rag', () => ({
  ragService: { saveProjectNote: jest.fn(), deleteDocument: jest.fn() },
}));

import { LanguageScreen } from '../../../src/language/LanguageScreen';
import { initialTutorMaterialsState, useTutorMaterials } from '../../../src/language/tutorMaterials';
import { useProjectStore } from '../../../src/stores/projectStore';
import { LANGUAGE_PROJECT_ID, languageProjectDescription, tutorPrompt } from '../../../src/language/tutor';
import { useLanguage } from '../../../src/language/store';

const NOTES = 'La familia es importante. Mi madre cocina paella los domingos. Practico español con mis amigos cada semana.';
const picker = () => require('@react-native-documents/picker') as { pick: jest.Mock; keepLocalCopy: jest.Mock };
const docs = () => require('../../../src/services/documentService').documentService as { processDocumentFromPath: jest.Mock };
const rag = () => require('../../../src/services/rag').ragService as { saveProjectNote: jest.Mock; deleteDocument: jest.Mock };

beforeEach(async () => {
  await AsyncStorage.clear();
  useTutorMaterials.setState(initialTutorMaterialsState());
  useLanguage.setState({ language: 'es-ES', content: {}, progress: {}, xp: 0, streak: { day: '', count: 0 }, listening: {}, myWords: {} });
  if (useProjectStore.getState().getProject(LANGUAGE_PROJECT_ID)) {
    useProjectStore.getState().updateProject(LANGUAGE_PROJECT_ID, {
      systemPrompt: tutorPrompt('Spanish', 1), description: languageProjectDescription('Spanish'),
    });
  }
  picker().pick.mockReset();
  picker().keepLocalCopy.mockReset();
  docs().processDocumentFromPath.mockReset();
  rag().saveProjectNote.mockReset().mockResolvedValue(101);
  rag().deleteDocument.mockReset().mockResolvedValue(undefined);
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe('LanguageScreen tutor materials', () => {
  it('imports a file, saves it as a Learn a language project document, and updates the tutor prompt', async () => {
    picker().pick.mockResolvedValueOnce([{ uri: 'content://docs/spanish', name: 'Spanish Notes.pdf', size: 1200 }]);
    picker().keepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: '/docs/spanish-notes.pdf' }]);
    docs().processDocumentFromPath.mockResolvedValueOnce({ textContent: NOTES, uri: '/docs/spanish-notes.pdf', fileName: 'Spanish Notes.pdf' });
    const view = render(<LanguageScreen />);
    expect(view.getByTestId('language-materials')).toBeTruthy();

    fireEvent.press(view.getByTestId('language-material-add-file'));
    await waitFor(() => expect(useTutorMaterials.getState().materials).toHaveLength(1));
    const material = useTutorMaterials.getState().materials[0];
    expect(material).toMatchObject({ title: 'Spanish Notes', sourceName: 'Spanish Notes.pdf', docId: 101 });
    expect(picker().pick).toHaveBeenCalledWith(expect.objectContaining({ mode: 'import', allowMultiSelection: false }));
    expect(docs().processDocumentFromPath).toHaveBeenCalledWith('/docs/spanish-notes.pdf', 'Spanish Notes.pdf', 120000);
    expect(rag().saveProjectNote).toHaveBeenCalledWith({
      projectId: LANGUAGE_PROJECT_ID, name: 'Tutor material - Spanish Notes', text: NOTES, mode: 'replace',
    });
    expect(view.getByTestId('language-material-notice').props.children).toContain('Spanish Notes');
    expect(view.getByTestId(`language-material-${material.id}`)).toBeTruthy();
    expect(useProjectStore.getState().getProject(LANGUAGE_PROJECT_ID)!.systemPrompt).toContain('Study materials added to this project: Spanish Notes');
    expect(useProjectStore.getState().getProject(LANGUAGE_PROJECT_ID)!.systemPrompt).toContain('patient Spanish tutor');
  });

  it('adds pasted notes and removes a material from both the list and the project prompt', async () => {
    const view = render(<LanguageScreen />);
    fireEvent.press(view.getByTestId('language-material-notes-toggle'));
    fireEvent.changeText(view.getByTestId('language-material-title'), 'Mi familia');
    fireEvent.changeText(view.getByTestId('language-material-text'), NOTES);
    fireEvent.press(view.getByTestId('language-material-save-notes'));
    await waitFor(() => expect(useTutorMaterials.getState().materials).toHaveLength(1));
    const material = useTutorMaterials.getState().materials[0];
    expect(material).toMatchObject({ title: 'Mi familia', sourceName: 'Pasted notes', docId: 101 });
    expect(rag().saveProjectNote).toHaveBeenCalledWith({
      projectId: LANGUAGE_PROJECT_ID, name: 'Tutor material - Mi familia', text: NOTES, mode: 'replace',
    });
    expect(useProjectStore.getState().getProject(LANGUAGE_PROJECT_ID)!.systemPrompt).toContain('Study materials added to this project: Mi familia');
    expect(view.getByTestId('language-material-notice').props.children).toContain('Mi familia');

    fireEvent.press(view.getByTestId(`language-material-remove-${material.id}`));
    await waitFor(() => expect(useTutorMaterials.getState().materials).toHaveLength(0));
    expect(rag().deleteDocument).toHaveBeenCalledWith(101);
    expect(view.queryByTestId(`language-material-${material.id}`)).toBeNull();
    expect(view.getByTestId('language-material-notice').props.children).toContain('Removed');
    expect(useProjectStore.getState().getProject(LANGUAGE_PROJECT_ID)!.systemPrompt).not.toContain('Mi familia');
  });

  it('cancels quietly, shows clear errors for unreadable files and short notes, and keeps the list empty', async () => {
    const view = render(<LanguageScreen />);
    picker().pick.mockRejectedValueOnce(Object.assign(new Error('cancelled'), { code: 'OPERATION_CANCELED' }));
    fireEvent.press(view.getByTestId('language-material-add-file'));
    await act(async () => { await Promise.resolve(); });
    expect(view.queryByTestId('language-material-error')).toBeNull();
    expect(useTutorMaterials.getState().materials).toHaveLength(0);

    picker().pick.mockResolvedValueOnce([{ uri: 'content://docs/empty', name: 'Empty.pdf', size: 10 }]);
    picker().keepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: '/docs/empty.pdf' }]);
    docs().processDocumentFromPath.mockResolvedValueOnce({ textContent: '   ', uri: '/docs/empty.pdf', fileName: 'Empty.pdf' });
    fireEvent.press(view.getByTestId('language-material-add-file'));
    await waitFor(() => expect(view.getByTestId('language-material-error').props.children).toContain('No readable words'));
    expect(useTutorMaterials.getState().materials).toHaveLength(0);

    fireEvent.press(view.getByTestId('language-material-notes-toggle'));
    fireEvent.changeText(view.getByTestId('language-material-text'), 'Hi');
    fireEvent.press(view.getByTestId('language-material-save-notes'));
    await waitFor(() => expect(view.getByTestId('language-material-error').props.children).toContain('too short'));
    expect(useTutorMaterials.getState().materials).toHaveLength(0);
    expect(rag().saveProjectNote).not.toHaveBeenCalled();
  });
});
