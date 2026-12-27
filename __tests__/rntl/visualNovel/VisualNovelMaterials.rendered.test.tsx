/** Rendered Visual Novel materials: import a file, paste notes, clear errors, play an imported lesson and remove it. */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VisualNovelScreen } from '../../../src/visualNovel/VisualNovelScreen';
import { initialVisualNovelData, useVisualNovelStore } from '../../../src/visualNovel/store';
import { lessonById } from '../../../src/visualNovel/catalog';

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

const TEXT = [
  'Photosynthesis happens in the chloroplasts of plant cells.',
  'Chlorophyll absorbs light energy from sunlight.',
  'Carbon dioxide and water are used to make glucose.',
  'Oxygen is released as a waste product.',
].join(' ');

const getPicker = () => require('@react-native-documents/picker') as { pick: jest.Mock; keepLocalCopy: jest.Mock };
const getDocs = () => require('../../../src/services/documentService').documentService as { processDocumentFromPath: jest.Mock };

const fileSetup = (text = TEXT) => {
  getPicker().pick.mockResolvedValueOnce([{ uri: 'content://docs/biology', name: 'Biology Notes.pdf', size: 1200 }]);
  getPicker().keepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: '/docs/biology-notes.pdf' }]);
  getDocs().processDocumentFromPath.mockResolvedValueOnce({ textContent: text, uri: '/docs/biology-notes.pdf', fileName: 'Biology Notes.pdf' });
};

beforeEach(async () => {
  await AsyncStorage.clear();
  useVisualNovelStore.setState(initialVisualNovelData());
  getPicker().pick.mockReset();
  getPicker().keepLocalCopy.mockReset();
  getDocs().processDocumentFromPath.mockReset();
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe('VisualNovelScreen your own materials', () => {
  it('imports a PDF file, selects the new lesson, plays it offline and removes it', async () => {
    fileSetup();
    const view = render(<VisualNovelScreen embedded />);
    expect(view.getByTestId('vn-materials')).toBeTruthy();
    expect(view.getByTestId('vn-material-attach')).toBeTruthy();
    expect(view.getByTestId('vn-material-notes-text')).toBeTruthy();

    fireEvent.press(view.getByTestId('vn-material-attach'));
    await waitFor(() => expect(useVisualNovelStore.getState().materials).toHaveLength(1));
    const material = useVisualNovelStore.getState().materials[0];
    expect(material).toMatchObject({ title: 'Biology Notes', sourceName: 'Biology Notes.pdf', license: 'imported' });
    expect(getPicker().pick).toHaveBeenCalledWith(expect.objectContaining({ mode: 'import', allowMultiSelection: false }));
    expect(getDocs().processDocumentFromPath).toHaveBeenCalledWith('/docs/biology-notes.pdf', 'Biology Notes.pdf');
    expect(useVisualNovelStore.getState().lessonId).toBe(material.lessonId);
    expect(view.getByTestId('vn-material-notice').props.children).toContain('Biology Notes');
    expect(view.getByTestId(`vn-material-row-${material.id}`)).toBeTruthy();
    expect(view.getByTestId('vn-source-excerpt').props.children).toContain('Photosynthesis');
    expect(view.getByTestId('vn-subject-imported').props.accessibilityState.selected).toBe(true);
    expect(view.getByTestId(`vn-lesson-${material.lessonId}`).props.accessibilityState.selected).toBe(true);

    fireEvent.press(view.getByTestId('vn-character-maya'));
    fireEvent.press(view.getByTestId('vn-difficulty-standard'));
    fireEvent.press(view.getByTestId('vn-length-3'));
    fireEvent.press(view.getByTestId('vn-start'));
    expect(view.getByTestId('vn-play')).toBeTruthy();
    expect(view.getByTestId('vn-session-note').props.children).toContain('Your material: Biology Notes');
    fireEvent.press(view.getByTestId('vn-choice-solo'));
    expect(view.getByTestId('vn-question').props.children).toContain('_____');
    expect(view.getByTestId('vn-progress-label').props.children).toBe('Question 1 of 3 · Standard');

    for (let i = 0; i < 3; i += 1) {
      const session = useVisualNovelStore.getState().activeSession!;
      const lesson = lessonById(session.lessonId, useVisualNovelStore.getState().customLessons);
      const question = lesson.questions.find((item) => item.id === session.questionIds[session.index])!;
      fireEvent.press(view.getByTestId(`vn-answer-${question.answer}`));
      expect(view.getByTestId('vn-feedback-title').props.children).toBe('Correct');
      if (i < 2) expect(view.getByText('Next question')).toBeTruthy();
      fireEvent.press(view.getByTestId('vn-next'));
    }
    expect(view.getByTestId('vn-summary')).toBeTruthy();
    expect(view.getByTestId('vn-summary-score').props.children).toBe('You answered 3 of 3 correctly.');
    expect(view.getByTestId('vn-summary-source').props.children).toContain('your material');
    expect(view.getByTestId('vn-summary-source').props.children).toContain('Biology Notes');
    expect(useVisualNovelStore.getState().progress['imported:maya']).toMatchObject({ total: 3, correct: 3 });

    fireEvent.press(view.getByTestId('vn-home'));
    expect(view.getByTestId('vn-setup')).toBeTruthy();
    fireEvent.press(view.getByTestId(`vn-material-remove-${material.id}`));
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);
    expect(useVisualNovelStore.getState().customLessons).toHaveLength(0);
    expect(view.queryByTestId('vn-subject-imported')).toBeNull();
    expect(view.queryByTestId('vn-source-excerpt')).toBeNull();
  });

  it('does not add a material when the picker is cancelled or the file has no readable text', async () => {
    const view = render(<VisualNovelScreen embedded />);

    getPicker().pick.mockRejectedValueOnce(Object.assign(new Error('cancelled'), { code: 'OPERATION_CANCELED' }));
    fireEvent.press(view.getByTestId('vn-material-attach'));
    await act(async () => { await Promise.resolve(); });
    expect(view.queryByTestId('vn-material-error')).toBeNull();
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);

    fileSetup('   \n  ');
    fireEvent.press(view.getByTestId('vn-material-attach'));
    await waitFor(() => expect(view.getByTestId('vn-material-error').props.children).toContain('No readable words'));
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);

    getPicker().pick.mockResolvedValueOnce([{ uri: 'content://docs/bad', name: 'Bad.pdf', size: 10 }]);
    getPicker().keepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: '/docs/bad.pdf' }]);
    getDocs().processDocumentFromPath.mockRejectedValueOnce(new Error('No readable text was found in "Bad.pdf". If it is a scan or a picture, try a clearer copy.'));
    fireEvent.press(view.getByTestId('vn-material-attach'));
    await waitFor(() => expect(view.getByTestId('vn-material-error').props.children).toContain('No readable words'));
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);
  });

  it('adds pasted notes after clear empty and too-short errors, then selects the notes lesson', async () => {
    const view = render(<VisualNovelScreen embedded />);
    fireEvent.press(view.getByTestId('vn-material-add-notes'));
    expect(view.getByTestId('vn-material-error').props.children).toContain('Add some text first');
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);
    fireEvent.changeText(view.getByTestId('vn-material-notes-text'), 'Too short.');
    fireEvent.press(view.getByTestId('vn-material-add-notes'));
    expect(view.getByTestId('vn-material-error').props.children).toContain('too short');
    expect(useVisualNovelStore.getState().materials).toHaveLength(0);

    fireEvent.changeText(view.getByTestId('vn-material-notes-title'), 'Cell energy notes');
    fireEvent.changeText(view.getByTestId('vn-material-notes-text'), TEXT);
    fireEvent.press(view.getByTestId('vn-material-add-notes'));
    expect(useVisualNovelStore.getState().materials).toHaveLength(1);
    const material = useVisualNovelStore.getState().materials[0];
    expect(material).toMatchObject({ title: 'Cell energy notes', license: 'user', sourceName: 'Pasted notes' });
    expect(useVisualNovelStore.getState().lessonId).toBe(material.lessonId);
    expect(view.getByTestId('vn-material-notice').props.children).toContain('Cell energy notes');
    expect(view.getByTestId('vn-source-note')).toBeTruthy();
    expect(view.getAllByText('Cell energy notes').length).toBeGreaterThan(0);
    expect(view.getByTestId(`vn-lesson-${material.lessonId}`).props.accessibilityState.selected).toBe(true);
    expect(view.queryByTestId('vn-material-error')).toBeNull();
  });
});
