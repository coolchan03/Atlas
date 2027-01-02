/** Loading errors and safer row controls in the Project Knowledge Base and Snapshots sections. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockGetDocuments = jest.fn<any, any[]>();
const mockListSnapshots = jest.fn<any, any[]>();
const mockTakeSnapshot = jest.fn<any, any[]>();
const mockRollbackSnapshot = jest.fn<any, any[]>();
const mockExportDocument = jest.fn<Promise<string>, unknown[]>(async () => 'report.pdf');

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: () => undefined,
}));

jest.mock('../../../src/stores/projectStore', () => {
  const state = { projects: [{ id: 'p1', name: 'Research', citeBooks: false, verifiedAnswers: false }] };
  const useProjectStore = Object.assign(
    (selector: (s: typeof state) => unknown) => selector(state),
    { getState: () => state },
  );
  return { useProjectStore };
});

jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: (...args: unknown[]) => mockGetDocuments(...args),
    toggleDocument: jest.fn(async () => undefined),
    deleteDocument: jest.fn(async () => undefined),
    indexDocument: jest.fn(async () => 1),
  },
}));

jest.mock('../../../src/atlasTools/projectSnapshots', () => ({
  listProjectSnapshots: (...args: unknown[]) => mockListSnapshots(...args),
  takeProjectSnapshot: (...args: unknown[]) => mockTakeSnapshot(...args),
  rollbackProjectSnapshot: (...args: unknown[]) => mockRollbackSnapshot(...args),
}));

jest.mock('../../../src/projects/projectDocumentExport', () => ({
  exportProjectDocument: (...args: unknown[]) => mockExportDocument(...args),
}));

jest.mock('../../../src/components/EmptyState', () => {
  const { Text } = require('react-native');
  return { EmptyState: ({ title }: { title: string }) => <Text testID="empty-state">{title}</Text> };
});
jest.mock('../../../src/components/OfficialStandardButton', () => ({ OfficialStandardButton: () => null }));
jest.mock('../../../src/components/DocRoleLine', () => ({ DocRoleLine: () => null }));
jest.mock('../../../src/components/SourceRulesBox', () => ({ SourceRulesBox: () => null }));
jest.mock('../../../src/components/CaseFileCard', () => ({ CaseFileCard: () => null }));
jest.mock('../../../src/components/ProjectDocumentComparison', () => ({ ProjectDocumentComparison: () => null }));
jest.mock('../../../src/components/ProjectPinGate', () => ({ ProjectPinGate: () => null }));
jest.mock('../../../src/knowledge/AddLinkBox', () => ({ AddLinkBox: () => null }));
jest.mock('../../../src/knowledge/AddProjectDocumentMenu', () => ({ AddProjectDocumentMenu: () => null }));
jest.mock('../../../src/screens/knowledge/usePrivatePickerAuthorization', () => ({
  usePrivatePickerAuthorization: () => jest.fn(async () => undefined),
}));
jest.mock('react-native-vector-icons/Feather', () => {
  const { Text } = require('react-native');
  return ({ name }: { name: string }) => <Text>{name}</Text>;
});
jest.mock('../../../src/theme', () => ({
  useTheme: () => ({
    colors: {
      text: '#000', textSecondary: '#444', textMuted: '#777', border: '#ccc', surface: '#fff',
      primary: '#06c', background: '#fff', error: '#b00',
    },
  }),
  useThemedStyles: () => new Proxy({}, { get: () => ({}) }),
}));

import { KnowledgeBaseSection } from '../../../src/screens/ProjectDetailKnowledgeBaseSection';
import { ProjectSnapshotsSection } from '../../../src/screens/ProjectSnapshotsSection';

const COLORS = {
  text: '#000', textSecondary: '#444', textMuted: '#777', border: '#ccc', surface: '#fff',
  primary: '#06c', background: '#fff', error: '#b00',
};
const STYLES = new Proxy({}, { get: () => ({}) }) as any;
const DOC = { id: 7, name: 'report.pdf', size: 2048, enabled: 1, path: '/docs/report.pdf', projectId: 'p1' };

beforeEach(() => {
  mockGetDocuments.mockReset();
  mockListSnapshots.mockReset();
  mockExportDocument.mockClear();
});

it('shows a retryable error instead of an empty state when project documents fail to load, and inner controls do not open the row', async () => {
  mockGetDocuments.mockRejectedValueOnce(new Error('vault offline')).mockResolvedValueOnce([DOC]);
  const onDocumentPress = jest.fn();
  const setAlertState = jest.fn();
  const view = render(
    <KnowledgeBaseSection
      projectId="p1" colors={COLORS} styles={STYLES} setAlertState={setAlertState}
      onNavigateToKb={jest.fn()} onDocumentPress={onDocumentPress} onCreateDocument={jest.fn()}
    />,
  );

  await waitFor(() => expect(view.getByTestId('project-kb-load-error')).toBeTruthy());
  expect(String(view.getByTestId('project-kb-load-error-message').props.children)).toMatch(/Could not load documents.*vault offline/);
  expect(view.queryByTestId('empty-state')).toBeNull();
  expect(view.queryByText('No documents added')).toBeNull();

  fireEvent.press(view.getByTestId('project-kb-retry'));
  await waitFor(() => expect(view.getByLabelText('Open report.pdf')).toBeTruthy());
  expect(view.queryByTestId('project-kb-load-error')).toBeNull();

  fireEvent.press(view.getByLabelText('Export report.pdf'));
  await waitFor(() => expect(mockExportDocument).toHaveBeenCalled());
  expect(onDocumentPress).not.toHaveBeenCalled();

  fireEvent.press(view.getByLabelText('Open report.pdf'));
  expect(onDocumentPress).toHaveBeenCalledWith(DOC);
});

it('shows a retryable error instead of an empty state when snapshots fail to load', async () => {
  mockListSnapshots.mockRejectedValueOnce(new Error('disk read failed')).mockResolvedValueOnce([]);
  const view = render(<ProjectSnapshotsSection projectId="p1" setAlertState={jest.fn()} />);

  await waitFor(() => expect(view.getByTestId('project-snapshots-load-error')).toBeTruthy());
  expect(String(view.getByTestId('project-snapshots-load-error-message').props.children)).toMatch(/Could not load snapshots.*disk read failed/);
  expect(view.queryByText('No snapshots yet')).toBeNull();

  fireEvent.press(view.getByTestId('project-snapshots-retry'));
  await waitFor(() => expect(mockListSnapshots).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(view.getByTestId('empty-state')).toBeTruthy());
  expect(view.queryByTestId('project-snapshots-load-error')).toBeNull();
});
