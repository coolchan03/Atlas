import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { PhotoStudioScreen } from '../../src/photo/PhotoStudioScreen';
import { runPhoto } from '../../src/photo/service';
import { pickPicture } from '../../src/services/pickPicture';
import { setTorch } from '../../src/photo/torch';

jest.mock('../../src/photo/service', () => ({ runPhoto: jest.fn() }));
jest.mock('../../src/services/pickPicture', () => ({ pickPicture: jest.fn() }));
jest.mock('../../src/photo/torch', () => ({ setTorch: jest.fn(async () => true) }));
jest.mock('../../src/translator/translateService', () => ({
  loadVisionModel: jest.fn(),
  visionChoices: () => ({ selectedCanSee: true, selectedName: '', others: [] }),
}));
jest.mock('../../src/atlasVoice/tts', () => ({ speakAndWait: jest.fn(), stop: jest.fn(), keepScreenOn: jest.fn() }));

beforeEach(() => (setTorch as jest.Mock).mockClear());

it('turns the torch on for the closeup the model asked for, then off again', async () => {
  (pickPicture as jest.Mock).mockResolvedValue({ asset: { uri: 'file:///first.jpg', type: 'image/jpeg' } });
  (runPhoto as jest.Mock)
    .mockResolvedValueOnce({ text: '', seen: 'A cap.', image: null, notes: { closeupReason: 'check the gills' } })
    .mockResolvedValueOnce({ text: '', seen: 'Close view of gills.', image: null });

  const screen = render(<PhotoStudioScreen />);
  fireEvent.press(screen.getByTestId('photo-camera'));
  await waitFor(() => expect(screen.getByTestId('closeup-take')).toBeTruthy());
  expect(setTorch).not.toHaveBeenCalled();

  fireEvent.press(screen.getByTestId('closeup-take'));
  await waitFor(() => expect(screen.getByText('Close view of gills.')).toBeTruthy());
  expect(setTorch).toHaveBeenNthCalledWith(1, true);
  expect(setTorch).toHaveBeenLastCalledWith(false);
});

it('toggles the torch from the photo studio', async () => {
  const screen = render(<PhotoStudioScreen />);
  fireEvent.press(screen.getByTestId('photo-torch'));
  await waitFor(() => expect(screen.getByText('Torch on')).toBeTruthy());
  expect(setTorch).toHaveBeenLastCalledWith(true);
  fireEvent.press(screen.getByTestId('photo-torch'));
  await waitFor(() => expect(screen.getByText('Torch off')).toBeTruthy());
  expect(setTorch).toHaveBeenLastCalledWith(false);
});
