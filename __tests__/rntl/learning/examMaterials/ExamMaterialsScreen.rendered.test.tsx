/** Exam materials screen: links, catalog filters, honest no-model fallback, verified AI picks, saving and 48dp controls. */
import React from 'react';
import { Clipboard, Linking, StyleSheet } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ExamMaterialsScreen } from '../../../../src/learning/examMaterials/ExamMaterialsScreen';
import { useSavedExamSources } from '../../../../src/learning/examMaterials/savedSources';
import { useProjectStore } from '../../../../src/stores/projectStore';
import type { UserDocument } from '../../../../src/learning/examMaterials/suggestions';

const mockGo = jest.fn();
jest.mock('../../../../src/shell/destinations', () => ({
  go: (...args: unknown[]) => mockGo(...args),
  goTab: jest.fn(),
  openEmergency: jest.fn(),
}));
jest.mock('../../../../src/services/rag', () => ({
  ragService: { getDocumentsByProject: jest.fn(async () => []) },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => false }),
  useRoute: () => ({ params: {} }),
  useIsFocused: () => true,
}));

const docs: UserDocument[] = [
  { id: 'p-math:9', title: 'Calculus notes week 3', projectId: 'p-math', projectName: 'Math study' },
];

let openSpy: jest.SpyInstance;
let copySpy: jest.SpyInstance;

beforeEach(() => {
  mockGo.mockClear();
  useSavedExamSources.setState({ saved: [] });
  openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  copySpy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('ExamMaterialsScreen', () => {
  it('opens the existing study tools, keeps the standalone header and uses 48dp controls', () => {
    const view = render(<ExamMaterialsScreen ask={null} userDocuments={[]} />);
    expect(view.getByTestId('exam-materials-screen')).toBeTruthy();
    expect(view.getByLabelText('Back')).toBeTruthy();
    expect(view.getByTestId('exam-study-state')).toBeTruthy();
    expect(view.getByTestId('exam-license-warning').props.children).toMatch(/Read the license/);

    const projectId = useProjectStore.getState().projects[0]?.id;
    fireEvent.press(view.getByTestId('dest-exam-dest-planner'));
    expect(mockGo).toHaveBeenLastCalledWith('Planner', undefined);
    fireEvent.press(view.getByTestId('dest-exam-dest-practice'));
    expect(mockGo).toHaveBeenLastCalledWith('Practice', { projectId });
    fireEvent.press(view.getByTestId('dest-exam-dest-ask-notes'));
    expect(mockGo).toHaveBeenLastCalledWith('AskNotes', undefined);
    fireEvent.press(view.getByTestId('dest-exam-dest-teach'));
    expect(mockGo).toHaveBeenLastCalledWith('TeachList', undefined);

    expect(StyleSheet.flatten(view.getByTestId('exam-level-college').props.style).minHeight).toBeGreaterThanOrEqual(48);
    expect(StyleSheet.flatten(view.getByTestId('exam-suggest-button').props.style).minHeight).toBeGreaterThanOrEqual(48);
    expect(StyleSheet.flatten(view.getByTestId('exam-type-all').props.style).minHeight).toBeGreaterThanOrEqual(48);
    expect(view.getByTestId('exam-level-college').props.accessibilityLabel).toBe('Level College');
  });

  it('hides its own heading when embedded in the Learn hub', () => {
    const view = render(<ExamMaterialsScreen embedded ask={null} userDocuments={[]} />);
    expect(view.queryByLabelText('Back')).toBeNull();
    expect(view.queryByText('Exam materials')).toBeNull();
    expect(view.getByTestId('exam-destinations')).toBeTruthy();
  });

  it('filters the open catalog by words and type, and marks free-to-view material as not open', () => {
    const view = render(<ExamMaterialsScreen ask={null} userDocuments={[]} />);
    expect(view.getByTestId('exam-source-openstax')).toBeTruthy();
    expect(view.getByTestId('exam-source-license-openstax').props.children).toMatch(/Open license/);

    fireEvent.changeText(view.getByTestId('exam-catalog-search'), 'khan');
    expect(view.queryByTestId('exam-source-openstax')).toBeNull();
    expect(view.getByTestId('exam-source-khan-academy')).toBeTruthy();
    expect(view.getByTestId('exam-source-license-khan-academy').props.children).toMatch(/Free to view, not open/);

    fireEvent.changeText(view.getByTestId('exam-catalog-search'), '');
    fireEvent.press(view.getByTestId('exam-type-public-domain'));
    expect(view.getByTestId('exam-source-nasa')).toBeTruthy();
    expect(view.getByTestId('exam-source-bls')).toBeTruthy();
    expect(view.queryByTestId('exam-source-openstax')).toBeNull();

    fireEvent.press(view.getByTestId('exam-type-free-course'));
    expect(view.getByTestId('exam-source-khan-academy')).toBeTruthy();
    expect(view.queryByTestId('exam-source-nasa')).toBeNull();

    fireEvent.press(view.getByTestId('exam-type-all'));
    fireEvent.changeText(view.getByTestId('exam-catalog-search'), 'zzzznotasubject');
    expect(view.getByTestId('exam-catalog-empty')).toBeTruthy();
  });

  it('opens and copies source links without downloading anything', () => {
    const view = render(<ExamMaterialsScreen ask={null} userDocuments={[]} />);
    fireEvent.press(view.getByTestId('exam-source-open-openstax'));
    expect(openSpy).toHaveBeenCalledWith('https://openstax.org/');
    fireEvent.press(view.getByTestId('exam-source-copy-openstax'));
    expect(copySpy).toHaveBeenCalledWith('https://openstax.org/');
    expect(view.getByTestId('exam-status').props.children).toMatch(/Copied the link to OpenStax/);
  });

  it('shows an honest no-model label and falls back to catalog matches and own documents', async () => {
    const view = render(<ExamMaterialsScreen ask={null} userDocuments={docs} />);
    expect(view.getByTestId('exam-model-status').props.children).toMatch(/need a downloaded local model/);
    expect(view.getByTestId('exam-user-docs-count').props.children).toMatch(/1 imported document found/);

    fireEvent.changeText(view.getByTestId('exam-topic-input'), 'calculus');
    fireEvent.press(view.getByTestId('exam-level-college'));
    fireEvent.press(view.getByTestId('exam-suggest-button'));

    await waitFor(() => expect(view.getByTestId('exam-suggest-result')).toBeTruthy());
    expect(view.getByTestId('exam-suggest-note').props.children).toMatch(/downloaded local model/);
    for (const id of ['catalog-openstax', 'catalog-mit-ocw', 'catalog-libretexts']) {
      expect(view.getByTestId(`exam-suggestion-${id}`)).toBeTruthy();
    }
    expect(view.getByTestId('exam-citation-catalog-openstax').props.children).toContain('https://openstax.org/');
    expect(view.getByTestId('exam-citation-catalog-openstax').props.children).toContain('CC BY 4.0');
    const docSuggestion = view.getByTestId('exam-suggestion-doc-p-math:9');
    expect(docSuggestion).toBeTruthy();
    expect(view.getByTestId('exam-citation-doc-p-math:9').props.children).toContain('Calculus notes week 3');

    fireEvent.press(view.getByTestId('exam-open-doc-doc-p-math:9'));
    expect(mockGo).toHaveBeenLastCalledWith('KnowledgeBase', { projectId: 'p-math' });

    fireEvent.press(view.getByTestId('exam-open-catalog-openstax'));
    expect(openSpy).toHaveBeenCalledWith('https://openstax.org/');
    fireEvent.press(view.getByTestId('exam-copy-catalog-mit-ocw'));
    expect(copySpy).toHaveBeenCalledWith('https://ocw.mit.edu/');

    fireEvent.press(view.getByTestId('exam-save-catalog-openstax'));
    await waitFor(() => expect(view.getByTestId('exam-saved')).toBeTruthy());
    expect(useSavedExamSources.getState().saved[0].suggestion.catalogId).toBe('openstax');
    expect(view.getByTestId('exam-saved-row-0')).toBeTruthy();
    expect(view.getByTestId('exam-saved-open-0')).toBeTruthy();
    expect(view.getByTestId('exam-status').props.children).toMatch(/Saved OpenStax for this topic/);
    expect(view.getByTestId('exam-save-catalog-openstax').props.accessibilityState.disabled).toBe(true);

    fireEvent.press(view.getByTestId('exam-saved-remove-0'));
    await waitFor(() => expect(view.queryByTestId('exam-saved')).toBeNull());
    expect(useSavedExamSources.getState().saved).toEqual([]);
  });

  it('clears old results when the topic changes, so saved rows always match the typed topic', async () => {
    const view = render(<ExamMaterialsScreen ask={null} userDocuments={docs} />);
    fireEvent.changeText(view.getByTestId('exam-topic-input'), 'calculus');
    fireEvent.press(view.getByTestId('exam-suggest-button'));
    await waitFor(() => expect(view.getByTestId('exam-suggest-result')).toBeTruthy());
    fireEvent.press(view.getByTestId('exam-save-catalog-openstax'));
    await waitFor(() => expect(view.getByTestId('exam-saved')).toBeTruthy());

    fireEvent.changeText(view.getByTestId('exam-topic-input'), 'physics');
    expect(view.queryByTestId('exam-suggest-result')).toBeNull();
    expect(view.queryByTestId('exam-saved')).toBeNull();
  });

  it('uses a local model pick only from the verified list and says suggestions must be checked', async () => {
    const ask = jest.fn(async () => JSON.stringify([{ id: 'mit-ocw', reason: 'Has problem sets and exams.' }]));
    const view = render(<ExamMaterialsScreen ask={ask} userDocuments={[]} />);
    expect(view.getByTestId('exam-model-status').props.children).toMatch(/AI suggestions are ready with test model/);
    fireEvent.changeText(view.getByTestId('exam-topic-input'), 'calculus');
    fireEvent.press(view.getByTestId('exam-suggest-button'));
    await waitFor(() => expect(view.getByTestId('exam-suggestion-catalog-mit-ocw')).toBeTruthy());
    expect(ask).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('exam-suggest-note').props.children).toMatch(/Suggested by your local model/);
    expect(view.getByTestId('exam-suggest-note').props.children).toMatch(/Check the license and read the source/);
    expect(view.getByTestId('exam-citation-catalog-mit-ocw').props.children).toContain('https://ocw.mit.edu/');
    expect(view.getByTestId('exam-suggestion-catalog-mit-ocw')).toBeTruthy();
    expect(view.queryByTestId('exam-suggestion-catalog-openstax')).toBeNull();
  });

  it('refuses a link the model invented and still shows verified matches', async () => {
    const ask = jest.fn(async () => JSON.stringify([
      { title: 'Pirated books', url: 'https://pirate-books.example/calculus', reason: 'Not real.' },
      { id: 'openstax', reason: 'Real open book.' },
    ]));
    const view = render(<ExamMaterialsScreen ask={ask} userDocuments={[]} />);
    fireEvent.changeText(view.getByTestId('exam-topic-input'), 'calculus');
    fireEvent.press(view.getByTestId('exam-suggest-button'));
    await waitFor(() => expect(view.getByTestId('exam-suggestion-catalog-openstax')).toBeTruthy());
    expect(view.getByTestId('exam-suggest-note').props.children).toMatch(/Refused 1 link/);
    expect(view.queryByText(/pirate-books\.example/)).toBeNull();
  });

  it('falls back with an honest message when the model call fails or finds no topic', async () => {
    const ask = jest.fn(async () => { throw new Error('No model loaded'); });
    const view = render(<ExamMaterialsScreen ask={ask} userDocuments={docs} />);
    fireEvent.press(view.getByTestId('exam-suggest-button'));
    await waitFor(() => expect(view.getByTestId('exam-suggest-note')).toBeTruthy());
    expect(view.getByTestId('exam-suggest-note').props.children).toMatch(/Type an exam or topic first/);
    expect(ask).not.toHaveBeenCalled();

    fireEvent.changeText(view.getByTestId('exam-topic-input'), 'calculus');
    fireEvent.press(view.getByTestId('exam-suggest-button'));
    await waitFor(() => expect(view.getByTestId('exam-suggest-result')).toBeTruthy());
    expect(view.getByTestId('exam-suggest-note').props.children).toMatch(/No model loaded/);
    expect(view.getByTestId('exam-suggestion-catalog-openstax')).toBeTruthy();
  });
});
