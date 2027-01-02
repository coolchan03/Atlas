/** KnowledgeBaseScreen: a failed load shows an error with Retry, and document row controls are not nested. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockGetDocuments = jest.fn<any, any[]>();
const mockLibraryStats = jest.fn<any, any[]>();
const mockResumeIndexing = jest.fn<any, any[]>();
const mockToggleDocument = jest.fn<Promise<void>, unknown[]>(async () => undefined);
const mockDeleteDocument = jest.fn<Promise<void>, unknown[]>(async () => undefined);
const mockExportDocument = jest.fn<Promise<string>, unknown[]>(async () => 'report.pdf');
const mockNavigate = jest.fn<any, any[]>();
const mockGoBack = jest.fn<any, any[]>();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
  useRoute: () => ({ params: { projectId: 'p1' } }),
  useFocusEffect: () => undefined,
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) => <View {...props}>{children}</View> };
});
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
jest.mock('../../../src/stores', () => {
  const state = { getProject: () => ({ id: 'p1', name: 'Research' }) };
  return {
    useProjectStore: (selector: (s: typeof state) => unknown) => selector(state),
  };
});
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: (...args: unknown[]) => mockGetDocuments(...args),
    libraryStats: (...args: unknown[]) => mockLibraryStats(...args),
    resumeIndexing: (...args: unknown[]) => mockResumeIndexing(...args),
    toggleDocument: (...args: unknown[]) => mockToggleDocument(...args),
    deleteDocument: (...args: unknown[]) => mockDeleteDocument(...args),
    indexDocument: jest.fn(async () => 1),
  },
}));
jest.mock('../../../src/services/rag/indexControl', () => ({
  IndexStopped: class IndexStopped extends Error {},
  gate: async () => true,
  useIndexControl: () => ({ paused: false, pause: jest.fn(), resume: jest.fn(), stop: jest.fn(), begin: jest.fn(), end: jest.fn() }),
}));
jest.mock('../../../src/projects/projectDocumentExport', () => ({
  exportProjectDocument: (...args: unknown[]) => mockExportDocument(...args),
}));
jest.mock('../../../src/screens/knowledge/usePrivatePickerAuthorization', () => ({
  usePrivatePickerAuthorization: () => jest.fn(async () => undefined),
}));
jest.mock('../../../src/components/OfficialStandardButton', () => ({ OfficialStandardButton: () => null }));
jest.mock('../../../src/components/DocRoleLine', () => ({ DocRoleLine: () => null }));
jest.mock('../../../src/components/ProjectPinGate', () => ({ ProjectPinGate: () => null }));
jest.mock('../../../src/components/ResearchLibrariesSection', () => ({ ResearchLibrariesSection: () => null }));
jest.mock('../../../src/researchDraft/ReadingQueueCard', () => ({ ReadingQueueCard: () => null }));
jest.mock('../../../src/researchDraft/readingQueueStore', () => ({
  useReadingQueue: { getState: () => ({ queueImported: jest.fn() }) },
}));
jest.mock('../../../src/connect/ConnectButton', () => ({ ConnectButton: () => null }));
jest.mock('../../../src/knowledge/AddProjectDocumentMenu', () => ({ AddProjectDocumentMenu: () => null }));
jest.mock('../../../src/atlasTools/packImport', () => ({ importZipPack: jest.fn(async () => null) }));
jest.mock('../../../src/utils/logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock('../../../src/utils/resolvePickedFileUri', () => ({ resolvePickedFileUri: jest.fn(async () => '/docs/report.pdf') }));
jest.mock('../../../src/utils/pickerErrorUtils', () => ({ isPickerStuck: () => false }));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => []),
  isErrorWithCode: () => false,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../../src/components/EmptyState', () => {
  const { Text } = require('react-native');
  return { EmptyState: ({ title }: { title: string }) => <Text testID="empty-state">{title}</Text> };
});

import { KnowledgeBaseScreen } from '../../../src/screens/KnowledgeBaseScreen';

const DOC = { id: 3, name: 'report.pdf', size: 2048, enabled: 1, path: '/docs/report.pdf', projectId: 'p1' };

beforeEach(() => {
  mockGetDocuments.mockReset();
  mockLibraryStats.mockReset();
  mockResumeIndexing.mockReset();
  mockExportDocument.mockClear();
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockLibraryStats.mockResolvedValue(null);
  mockResumeIndexing.mockResolvedValue(0);
});

it('shows a retryable error instead of an empty state, and row controls do not open the document', async () => {
  mockGetDocuments.mockRejectedValueOnce(new Error('database locked')).mockResolvedValueOnce([DOC]);
  const view = render(<KnowledgeBaseScreen />);

  await waitFor(() => expect(view.getByTestId('kb-load-error-card')).toBeTruthy());
  expect(String(view.getByTestId('kb-load-error-message').props.children)).toMatch(/database locked/);
  expect(view.queryByTestId('empty-state')).toBeNull();

  fireEvent.press(view.getByTestId('kb-load-retry'));
  await waitFor(() => expect(view.getByLabelText('Open report.pdf')).toBeTruthy());
  expect(view.queryByTestId('kb-load-error-card')).toBeNull();

  fireEvent.press(view.getByLabelText('Export report.pdf'));
  await waitFor(() => expect(mockExportDocument).toHaveBeenCalled());
  expect(mockNavigate).not.toHaveBeenCalled();

  fireEvent.press(view.getByLabelText('Open report.pdf'));
  expect(mockNavigate).toHaveBeenCalled();
});
