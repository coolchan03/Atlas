/** A picture leaves the gallery only when its file is gone, and a failed delete says so. */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import { deleteGalleryFile, missingImageIds } from '../../../src/services/galleryStorage';
import { onnxImageGeneratorService } from '../../../src/services';
import { useGalleryActions } from '../../../src/screens/GalleryScreen/useGalleryActions';
import { useAppStore } from '../../../src/stores';

const image = (id: string) => ({ id, prompt: '', imagePath: `/img/${id}.png`, width: 1, height: 1, steps: 1, seed: 0, modelId: '', createdAt: '1' });

afterEach(() => jest.restoreAllMocks());

it('counts an already missing file as deleted, and a file that stays as not deleted', async () => {
  jest.spyOn(onnxImageGeneratorService, 'deleteGeneratedImage').mockRejectedValue(Object.assign(new Error('gone'), { code: 'NOT_FOUND' }));
  jest.spyOn(RNFS, 'exists').mockResolvedValue(false);
  expect(await deleteGalleryFile(image('a'))).toBe(true);
  jest.spyOn(RNFS, 'exists').mockResolvedValue(true);
  jest.spyOn(RNFS, 'unlink').mockRejectedValue(new Error('busy'));
  expect(await deleteGalleryFile(image('a'))).toBe(false);
  jest.spyOn(RNFS, 'exists').mockImplementation(async (p: string) => !p.includes('b.png'));
  expect(await missingImageIds([image('a'), image('b')])).toEqual(['b']);
});

function Harness() {
  const g = useGalleryActions(undefined);
  return (
    <View>
      {g.displayImages.map((i) => <TouchableOpacity key={i.id} testID={`pick-${i.id}`} onPress={() => g.toggleImageSelection(i.id)}><Text>{i.id}</Text></TouchableOpacity>)}
      <TouchableOpacity testID="delete" onPress={g.handleDeleteSelected} />
      {g.alertState.buttons?.map((b) => <TouchableOpacity key={b.text} testID={`alert-${b.text}`} onPress={b.onPress} />)}
      <Text testID="alert">{g.alertState.title}</Text>
    </View>
  );
}

it('keeps what could not be deleted and reports it', async () => {
  useAppStore.setState({ generatedImages: [image('a'), image('b')], hiddenImages: [] });
  jest.spyOn(RNFS, 'exists').mockResolvedValue(true);
  jest.spyOn(RNFS, 'unlink').mockRejectedValue(new Error('busy'));
  jest.spyOn(onnxImageGeneratorService, 'deleteGeneratedImage').mockImplementation(async (id) => id === 'a');
  const view = render(<Harness />);
  fireEvent.press(view.getByTestId('pick-a'));
  fireEvent.press(view.getByTestId('pick-b'));
  fireEvent.press(view.getByTestId('delete'));
  fireEvent.press(view.getByTestId('alert-Delete'));
  await waitFor(() => expect(view.getByTestId('alert').props.children).toBe('Some were not deleted'));
  expect(useAppStore.getState().generatedImages.map((i) => i.id)).toEqual(['b']);
});
