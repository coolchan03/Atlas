import React from 'react';
import { render } from '@testing-library/react-native';
import { FolderHelperScreen } from '../../src/folders/FolderHelperScreen';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

describe('Folder helper screen', () => {
  it('starts with a folder picker and says nothing is deleted', () => {
    const view = render(<FolderHelperScreen />);
    expect(view.getByTestId('folder-choose')).toBeTruthy();
    expect(view.getByText(/nothing is deleted/)).toBeTruthy();
  });
});
