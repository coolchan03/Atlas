import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { PhotoStudioScreen } from '../../src/photo/PhotoStudioScreen';
import { runPhoto } from '../../src/photo/service';
import { pickPicture } from '../../src/services/pickPicture';

jest.mock('../../src/photo/service', () => ({ runPhoto: jest.fn() }));
jest.mock('../../src/services/pickPicture', () => ({ pickPicture: jest.fn() }));
jest.mock('../../src/translator/translateService', () => ({
  loadVisionModel: jest.fn(),
  visionChoices: () => ({ selectedCanSee: true, selectedName: '', others: [] }),
}));
jest.mock('../../src/atlasVoice/tts', () => ({
  speakAndWait: jest.fn(),
  stop: jest.fn(),
  keepScreenOn: jest.fn(),
}));

it('shows the look-alike comparison and offers a closeup photo the model asked for', async () => {
  (pickPicture as jest.Mock).mockResolvedValue({ asset: { uri: 'file:///first.jpg', type: 'image/jpeg' } });
  (runPhoto as jest.Mock)
    .mockResolvedValueOnce({
      text: '',
      seen: 'A pale cap on a mossy log.',
      image: null,
      notes: {
        identified: 'Chanterelle',
        lookalikes: [{ name: 'Jack-o-lantern', difference: 'Gills run down the stem' }],
        closeupReason: 'check whether the gills fork',
      },
    })
    .mockResolvedValueOnce({ text: '', seen: 'Close view of gills.', image: null });

  const screen = render(<PhotoStudioScreen />);
  fireEvent.press(screen.getByTestId('photo-camera'));

  await waitFor(() => expect(screen.getByTestId('lookalike-compare')).toBeTruthy());
  expect(screen.getByText('Take a second photo with the torch on: check whether the gills fork')).toBeTruthy();

  fireEvent.press(screen.getByTestId('closeup-take'));
  await waitFor(() => expect(screen.getByText('Close view of gills.')).toBeTruthy());
  expect(screen.queryByTestId('closeup-request')).toBeNull();
});
