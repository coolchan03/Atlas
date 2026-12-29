/** The Models screen has one Installed tab that embeds the same My Models experience instead of navigating to a competing screen. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      navigate: mockNavigate,
      setParams: jest.fn(),
      goBack: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    }),
    useRoute: () => ({ params: {} }),
    useFocusEffect: (cb: () => void) => cb(),
    useIsFocused: () => true,
  };
});

jest.mock('react-native-spotlight-tour', () => ({
  AttachStep: ({ children }: any) => children,
}));

jest.mock('../../../src/components/OfflineNote', () => ({ OfflineNote: () => null }));

jest.mock('../../../src/components/CustomAlert', () => {
  const { View } = require('react-native');
  return {
    CustomAlert: (_props: any) => <View testID="custom-alert" />,
    showAlert: jest.fn((opts: any) => ({ visible: true, ...opts })),
    hideAlert: jest.fn(() => ({ visible: false })),
    initialAlertState: { visible: false },
  };
});

jest.mock('../../../src/components/models/PendingBrowserImports', () => ({ PendingBrowserImports: () => null }));

jest.mock('../../../src/components/MissingFeatureNote', () => ({ MissingFeatureForTab: () => null }));

jest.mock('../../../src/screens/ModelsScreen/useModelsScreen', () => {
  const ReactLib = require('react');
  return {
    useModelsScreen: () => {
      const [activeTab, setActiveTab] = ReactLib.useState('text');
      return {
        navigation: { navigate: mockNavigate },
        activeTab,
        setActiveTab,
        alertState: { visible: false },
        setAlertState: jest.fn(),
        isImporting: false,
        importProgress: null,
        downloadBadgeCount: 0,
        focusTrigger: 0,
        handleImportLocalModel: jest.fn(),
        selectedModel: null,
        setSelectedModel: jest.fn(),
        setModelFiles: jest.fn(),
        setFilterState: jest.fn(),
        setTextFiltersVisible: jest.fn(),
        setImageFiltersVisible: jest.fn(),
      };
    },
  };
});

jest.mock('../../../src/screens/ModelsScreen/TextModelsTab', () => {
  const { View } = require('react-native');
  return { TextModelsTab: () => <View testID="text-models-tab-mock" /> };
});
jest.mock('../../../src/screens/ModelsScreen/ImageModelsTab', () => {
  const { View } = require('react-native');
  return { ImageModelsTab: () => <View testID="image-models-tab-mock" /> };
});
jest.mock('../../../src/screens/ModelsScreen/TranscriptionModelsTab', () => {
  const { Text } = require('react-native');
  return { TranscriptionModelsTab: () => <Text>Transcription</Text> };
});
jest.mock('../../../src/screens/MyModelsScreen', () => {
  const { View, Text } = require('react-native');
  return {
    MyModelsScreen: ({ embedded }: { embedded?: boolean }) => (
      <View testID="my-models-screen-mock">
        <Text>{embedded ? 'embedded' : 'standalone'}</Text>
      </View>
    ),
  };
});

import { ModelsScreen } from '../../../src/screens/ModelsScreen';

describe('ModelsScreen installed consolidation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens the single embedded Installed experience from the My models button and tab', async () => {
    const view = render(<ModelsScreen />);
    await waitFor(() => expect(view.getByTestId('models-screen')).toBeTruthy());
    expect(view.getByTestId('installed-models-tab')).toBeTruthy();
    expect(view.getByTestId('text-models-tab-mock')).toBeTruthy();
    expect(view.queryByTestId('my-models-screen-mock')).toBeNull();

    fireEvent.press(view.getByTestId('my-models'));

    await waitFor(() => expect(view.getByTestId('my-models-screen-mock')).toBeTruthy());
    expect(view.getByText('embedded')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalledWith('MyModels');
    expect(view.queryByTestId('import-local-model')).toBeNull();

    fireEvent.press(view.getByText('Text Models'));
    await waitFor(() => expect(view.getByTestId('text-models-tab-mock')).toBeTruthy());
    fireEvent.press(view.getByTestId('installed-models-tab'));
    await waitFor(() => expect(view.getByTestId('my-models-screen-mock')).toBeTruthy());
  });
});
