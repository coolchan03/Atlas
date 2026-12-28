import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QuickAnswerScreen } from '../../../src/quick/QuickAnswerScreen';
import { AuthorControlsPanel } from '../../../src/book/AuthorControlsPanel';
import { CharacterIdentitySettings } from '../../../src/components/CharacterIdentitySettings';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

describe('refinement wiring screens', () => {
  it('sends a Quick Ask answer to the main workspace when the window uses openInWorkspace', async () => {
    const openInWorkspace = jest.fn();
    const deps = { search: async () => [{ title: 'IRS page', snippet: 's', url: 'https://irs.gov/x' }], ask: async () => 'File Schedule C [1].' };
    const view = render(<QuickAnswerScreen deps={deps as any} openInWorkspace={openInWorkspace} />);
    fireEvent.changeText(view.getByTestId('quick-question'), 'Which form?');
    fireEvent.press(view.getByTestId('quick-ask'));
    await waitFor(() => expect(view.getByTestId('quick-result')).toBeTruthy());
    fireEvent.press(view.getByTestId('quick-deeper'));
    expect(openInWorkspace).toHaveBeenCalledWith(expect.stringContaining('File Schedule C [1].'));
  });

  it('shows word counts, story facts, print preview and separate review reports on a book run', () => {
    const view = render(
      <AuthorControlsPanel
        chapters={[{ title: 'One', text: 'Mara met Ivo in Paris on Monday.' }, { title: 'Two', text: 'Mara found the key.' }]}
        bible={{ characters: ['Mara'], timeline: ['Paris'], threads: ['Open: Who took the key?'] }}
        findings={[{ severity: 'major', problem: 'Mara forgot the key' }, { severity: 'minor', problem: 'Slow opening' }]}
      />,
    );
    expect(view.getByTestId('author-word-total').props.children.join('')).toContain('11 words in 2 chapters');
    expect(view.getByTestId('author-open-threads').props.children.join('')).toContain('Open: Who took the key?');
    expect(view.getByTestId('author-characters').props.children.join('')).toContain('Mara (2');
    expect(view.getByTestId('author-continuity').props.children).toContain('Mara forgot the key');
    const criticText = String(view.getByTestId('author-critic').props.children);
    expect(criticText).toContain('Critic report (separate from continuity)');
    expect(criticText).not.toContain('Mara forgot the key');
  });

  it('lets the person hide all Shelly mascot art from identity settings', () => {
    const onChange = jest.fn();
    const view = render(<CharacterIdentitySettings appearance={{ mascotMode: 'full', mascotVisible: true }} onChange={onChange} />);
    fireEvent.press(view.getByTestId('identity-mascot-visible-hidden'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ mascotMode: 'hidden', mascotVisible: false, characterArtMode: 'minimal' }));
  });
});
