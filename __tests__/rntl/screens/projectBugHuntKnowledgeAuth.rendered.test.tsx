/** A protected project asks for the PIN again after the system picker comes back, before indexing a picked file. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockAuthorize = jest.fn(async () => undefined);
const mockIndexDocument = jest.fn(async () => 1);
const mockPick = jest.fn(async () => [{ uri: 'content://mock/doc.pdf', name: 'doc.pdf', size: 100 }]);

jest.mock('../../../src/screens/knowledge/usePrivatePickerAuthorization', () => ({
  usePrivatePickerAuthorization: () => mockAuthorize,
}));
jest.mock('../../../src/stores/projectStore', () => {
  const state = { projects: [{ id: 'proj1', name: 'Protected', pinVerifier: 'verifier' }] };
  return {
    useProjectStore: Object.assign(
      (selector: (s: typeof state) => unknown) => selector(state),
      { getState: () => state },
    ),
  };
});
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async () => []),
    indexDocument: (...args: unknown[]) => mockIndexDocument(...(args as [])),
  },
}));
jest.mock('@react-native-documents/picker', () => ({
  pick: () => mockPick(),
  isErrorWithCode: () => false,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../../src/utils/resolvePickedFileUri', () => ({
  resolvePickedFileUri: jest.fn(async () => '/local/doc.pdf'),
}));
jest.mock('../../../src/utils/pickerErrorUtils', () => ({ isPickerStuck: () => false }));
jest.mock('../../../src/theme', () => ({
  useTheme: () => ({ colors: { text: '#000', textSecondary: '#444', textMuted: '#777', border: '#ccc', surface: '#fff', primary: '#06c', background: '#fff', error: '#b00' } }),
  useThemedStyles: () => ({}),
}));
jest.mock('react-native-vector-icons/Feather', () => {
  const { Text } = require('react-native');
  return ({ name }: { name: string }) => <Text>{name}</Text>;
});
jest.mock('../../../src/components/Button', () => {
  const { TouchableOpacity, Text } = require('react-native');
  return {
    Button: ({ title, onPress, disabled }: any) => (
      <TouchableOpacity onPress={onPress} disabled={disabled} testID={`button-${title}`}><Text>{title}</Text></TouchableOpacity>
    ),
  };
});
jest.mock('../../../src/components/OfficialStandardButton', () => ({ OfficialStandardButton: () => null }));
jest.mock('../../../src/components/DocRoleLine', () => ({ DocRoleLine: () => null }));
jest.mock('../../../src/components/SourceRulesBox', () => ({ SourceRulesBox: () => null }));
jest.mock('../../../src/components/CaseFileCard', () => ({ CaseFileCard: () => null }));
jest.mock('../../../src/components/ProjectDocumentComparison', () => ({ ProjectDocumentComparison: () => null }));
jest.mock('../../../src/components/EmptyState', () => ({ EmptyState: () => null }));
jest.mock('../../../src/knowledge/AddLinkBox', () => ({ AddLinkBox: () => null }));
jest.mock('../../../src/knowledge/AddProjectDocumentMenu', () => {
  const { TouchableOpacity, Text } = require('react-native');
  return {
    AddProjectDocumentMenu: ({ visible, onPickFiles }: any) => (visible ? <TouchableOpacity testID="pick-files" onPress={onPickFiles}><Text>pick</Text></TouchableOpacity> : null),
  };
});

import { KnowledgeBaseSection } from '../../../src/screens/ProjectDetailKnowledgeBaseSection';

it('re-authorizes a protected project picker session before indexing the chosen file', async () => {
  const styles = new Proxy({}, { get: () => ({}) }) as any;
  const colors = { primary: '#06c', text: '#000', textSecondary: '#444', textMuted: '#777', border: '#ccc', surface: '#fff', background: '#fff', error: '#b00' };
  const view = render(
    <KnowledgeBaseSection projectId="proj1" colors={colors} styles={styles} setAlertState={jest.fn()} onNavigateToKb={jest.fn()} onDocumentPress={jest.fn()} onCreateDocument={jest.fn()} />,
  );
  fireEvent.press(view.getByTestId('button-Add'));
  fireEvent.press(view.getByTestId('pick-files'));
  await waitFor(() => expect(mockIndexDocument).toHaveBeenCalled());
  expect(mockAuthorize).toHaveBeenCalledWith(true);
  expect(mockAuthorize.mock.invocationCallOrder[0]).toBeLessThan(mockIndexDocument.mock.invocationCallOrder[0]);
});
