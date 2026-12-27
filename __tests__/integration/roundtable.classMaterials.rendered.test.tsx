/** Class from a document: import a file or a project document and use its text in the class prompt. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  keepLocalCopy: jest.fn(),
  types: { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', plainText: 'text/plain' },
  isErrorWithCode: (e: any) => !!e?.code,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
const prompts: string[] = [];
jest.mock('../../src/roundtable/localModel', () => ({
  roundtableModelInfo: () => ({ mode: 'local', name: 'Test model', id: 'test-model' }),
  roundtableModelNote: () => 'Test model note.',
  createRoundtable: () => ({
    mode: 'local',
    ask: async (_system: string, user: string) => { prompts.push(user); return 'Teacher reply from the class.'; },
    useModel: async () => undefined,
    modelUsed: () => 'test-model',
    restore: async () => undefined,
  }),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

const MATERIAL = `${'Cells are the basic unit of life and use energy. '.repeat(95)}END_OF_MATERIAL`;

const setup = async () => {
  installNativeBoundary({ fs: true });
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  const { useRoundtables } = require('../../src/roundtable/store');
  useRoundtables.setState({ sessions: [] });
  const rtl = requireRTL();
  const React = require('react');
  const { RoundtableScreen } = require('../../src/roundtable/RoundtableScreen');
  return { rtl, React, RoundtableScreen, useRoundtables };
};

it('imports a file into class material and sends the end of the material to the teacher prompt', async () => {
  prompts.length = 0;
  const { rtl, React, RoundtableScreen, useRoundtables } = await setup();
  const picker = require('@react-native-documents/picker');
  picker.pick.mockResolvedValueOnce([{ uri: 'file:///phone/cell_notes.pdf', name: 'cell_notes.pdf', type: 'application/pdf' }]);
  picker.keepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: 'file:///docs/cell_notes.pdf' }]);
  const { documentService } = require('../../src/services/documentService');
  jest.spyOn(documentService, 'processDocumentFromPath').mockResolvedValueOnce({
    id: 'd1', type: 'document', uri: 'file:///docs/cell_notes.pdf', fileName: 'cell_notes.pdf', textContent: MATERIAL,
  });
  const view = rtl.render(React.createElement(RoundtableScreen));
  rtl.fireEvent.press(view.getByTestId('roundtable-format-class'));
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-material-panel')).toBeTruthy());
  expect(view.queryByTestId('roundtable-material-panel')).toBeTruthy();
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('roundtable-material-import')); });
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-material-status').props.children).toBe('Added material: cell_notes.pdf.'));
  const notes = String(view.getByTestId('roundtable-notes').props.value);
  expect(notes).toContain('MATERIAL: cell_notes.pdf');
  expect(notes).toContain('END_OF_MATERIAL');
  expect(view.getByTestId('roundtable-topic').props.value).toBe('cell notes');

  rtl.fireEvent.press(view.getByTestId('roundtable-start'));
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-run')).toBeTruthy(), { timeout: 8000 });
  await rtl.waitFor(() => expect(prompts.length).toBeGreaterThan(0), { timeout: 8000 });
  expect(prompts[0]).toContain('MATERIAL: cell_notes.pdf');
  expect(prompts[0]).toContain('END_OF_MATERIAL');
  await rtl.waitFor(() => expect(useRoundtables.getState().sessions.length).toBeGreaterThan(0), { timeout: 8000 });
  expect(useRoundtables.getState().sessions[0].notes).toContain('END_OF_MATERIAL');
  view.unmount();
}, 30000);

it('shows a clear error when an imported file has no readable words', async () => {
  const { rtl, React, RoundtableScreen } = await setup();
  const picker = require('@react-native-documents/picker');
  picker.pick.mockResolvedValueOnce([{ uri: 'file:///phone/scan.pdf', name: 'scan.pdf', type: 'application/pdf' }]);
  picker.keepLocalCopy.mockResolvedValueOnce([{ status: 'success', localUri: 'file:///docs/scan.pdf' }]);
  const { documentService } = require('../../src/services/documentService');
  jest.spyOn(documentService, 'processDocumentFromPath').mockResolvedValueOnce({
    id: 'd2', type: 'document', uri: 'file:///docs/scan.pdf', fileName: 'scan.pdf', textContent: '   ',
  });
  const view = rtl.render(React.createElement(RoundtableScreen));
  rtl.fireEvent.press(view.getByTestId('roundtable-format-class'));
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-material-import')).toBeTruthy());
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('roundtable-material-import')); });
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-material-error').props.children).toContain('no readable words'));
  expect(view.getByTestId('roundtable-notes').props.value).toBe('');
  view.unmount();
}, 30000);

it('lets a class use a project document when opened in a project', async () => {
  const { rtl, React, RoundtableScreen } = await setup();
  const projectFiles = require('../../src/artifacts/projectFiles');
  jest.spyOn(projectFiles, 'loadProjectDocs').mockResolvedValueOnce([{ id: 7, name: 'Biology notes.md', path: 'atlas-note:7', size: 120 }]);
  const { ragService } = require('../../src/services/rag');
  jest.spyOn(ragService, 'readDocumentText').mockResolvedValueOnce('Project material about mitochondria. END_PROJECT_MATERIAL');
  const { NavigationRouteContext } = require('@react-navigation/native');
  const view = rtl.render(
    React.createElement(NavigationRouteContext.Provider as never, { value: { params: { formatId: 'class', projectId: 'proj-1', topic: 'Cells' } } },
      React.createElement(RoundtableScreen)),
  );
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-material-project')).toBeTruthy());
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('roundtable-material-project')); });
  await rtl.waitFor(() => expect(view.getByTestId('roundtable-material-project-doc-7')).toBeTruthy());
  await rtl.act(async () => { rtl.fireEvent.press(view.getByTestId('roundtable-material-project-doc-7')); });
  await rtl.waitFor(() => expect(String(view.getByTestId('roundtable-notes').props.value)).toContain('END_PROJECT_MATERIAL'));
  expect(view.getByTestId('roundtable-material-status').props.children).toBe('Added material: Biology notes.md.');
  view.unmount();
}, 30000);
