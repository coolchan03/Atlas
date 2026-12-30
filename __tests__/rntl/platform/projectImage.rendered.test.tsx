/** A project can carry its own picture, which falls back to the letter when it cannot load and never shows when locked. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { ProjectIconPicker } from '../../../src/components/ProjectIconPicker';
import { ProjectBadge } from '../../../src/projects/ProjectBadge';

const project = { id: 'p1', name: 'Bakery', iconImage: 'data:image/png;base64,AAAA' };

it('chooses an image and hands it to the form', async () => {
  (launchImageLibrary as jest.Mock).mockResolvedValue({ assets: [{ base64: 'AAAA', type: 'image/png' }] });
  const onImage = jest.fn();
  const view = render(<ProjectIconPicker value="" onChange={() => {}} image="" onImageChange={onImage} />);
  fireEvent.press(view.getByTestId('project-image-choose'));
  await waitFor(() => expect(onImage).toHaveBeenCalledWith(project.iconImage));
});

it('shows the letter when the image fails, and nothing of it when locked', () => {
  const view = render(<ProjectBadge project={project} size={15} color="#000" letterStyle={{}} />);
  fireEvent(view.getByTestId('project-image-p1'), 'error');
  expect(view.getByText('B')).toBeTruthy();
  const locked = render(<ProjectBadge project={{ ...project, pinVerifier: 'v' }} size={15} color="#000" letterStyle={{}} />);
  expect(locked.queryByTestId('project-image-p1')).toBeNull();
});
