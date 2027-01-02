/**
 * Focused checks for the outdoor/media/utility screen polish:
 * labels, selected state, touch targets, search clear and error-safe actions.
 */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../../../src/utils/shareItem', () => ({ shareItem: jest.fn(async () => true) }));
jest.mock('../../../src/study/exportFiles', () => ({ saveExistingFile: jest.fn(async () => 'briefing.wav') }));
jest.mock('../../../src/components/AnimatedEntry', () => ({ AnimatedEntry: ({ children }: { children: React.ReactNode }) => children }));

import { PageDots } from '../../../src/screens/compass/Readout';
import { GalleryTools } from '../../../src/screens/GalleryScreen/GalleryTools';
import { ApplySitesSection } from '../../../src/screens/ApplySitesSection';
import { EpisodeAudioReady } from '../../../src/screens/EpisodeAudioButtons';
import { GalleryGridItem } from '../../../src/screens/GalleryScreen/GridItem';
import { useGalleryPrefs } from '../../../src/gallery/galleryPrefs';
import { useSiteGrants } from '../../../src/services/browser/siteGrants';
import { shareItem } from '../../../src/utils/shareItem';
import { saveExistingFile } from '../../../src/study/exportFiles';

beforeEach(() => {
  jest.clearAllMocks();
  useGalleryPrefs.setState({ query: '', project: null, favoritesOnly: false, favorites: [], oldestFirst: false });
  useSiteGrants.setState({ sites: {}, applySites: {}, submissions: [], hideAgent: false });
});

describe('compass page dots', () => {
  it('are 48 dp buttons with a label and selected state', () => {
    const onPick = jest.fn();
    const view = render(<PageDots levelMode={false} ink="#fff" onPick={onPick} />);
    const level = view.getByLabelText('Show the level');
    expect(level.props.accessibilityRole).toBe('button');
    expect(level.props.accessibilityState).toEqual({ selected: false });
    expect(StyleSheet.flatten(level.props.style)).toMatchObject({ width: 48, height: 48 });
    fireEvent.press(level);
    expect(onPick).toHaveBeenCalledWith(true);
  });
});

describe('gallery tools', () => {
  it('offers a clear button for the picture search and 48 dp filter chips', () => {
    const view = render(<GalleryTools projects={[]} />);
    const input = view.getByTestId('gallery-search');
    expect(input.props.returnKeyType).toBe('search');
    expect(input.props.autoCorrect).toBe(false);

    fireEvent.changeText(input, 'boat');
    expect(useGalleryPrefs.getState().query).toBe('boat');
    const clear = view.getByTestId('gallery-search-clear');
    expect(clear.props.accessibilityRole).toBe('button');
    expect(clear.props.accessibilityLabel).toBe('Clear picture search');
    fireEvent.press(clear);
    expect(useGalleryPrefs.getState().query).toBe('');

    const sort = view.getByTestId('gallery-sort');
    expect(sort.props.accessibilityRole).toBe('button');
    expect(StyleSheet.flatten(sort.props.style)).toMatchObject({ minHeight: 48 });
  });

  it('tells a screen reader how to select a picture in the grid', () => {
    const onPress = jest.fn();
    const onLongPress = jest.fn();
    const view = render(
      <GalleryGridItem
        item={{ id: 'p1', prompt: 'A blue boat', imagePath: '/tmp/boat.png' } as never}
        index={0}
        isSelectMode={false}
        isSelected={false}
        onPress={onPress}
        onLongPress={onLongPress}
      />,
    );
    const picture = view.getByRole('button', { name: 'Picture: A blue boat' });
    expect(picture.props.accessibilityHint).toMatch(/Long press to select/);
    fireEvent(picture, 'longPress');
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });
});

describe('apply sites section', () => {
  it('turns another allowed host off with a labelled 48 dp button', () => {
    useSiteGrants.setState({ applySites: { 'other.example.com': Date.now() } });
    const view = render(<ApplySitesSection address="https://shop.example.com/checkout" />);
    const off = view.getByTestId('apply-stop-other.example.com');
    expect(off.props.accessibilityRole).toBe('button');
    expect(off.props.accessibilityLabel).toBe('Turn off submitting applications on other.example.com');
    expect(StyleSheet.flatten(off.props.style)).toMatchObject({ minHeight: 48 });
    fireEvent.press(off);
    expect(useSiteGrants.getState().applySites).toEqual({});
  });
});

describe('briefing audio actions', () => {
  it('shares and saves a finished audio file through labelled buttons', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = render(<EpisodeAudioReady audio={{ path: '/tmp/show.wav', seconds: 65 }} title="My briefing" />);
    expect(view.getByRole('button', { name: 'Share audio' })).toBeTruthy();
    expect(view.getByRole('button', { name: 'Save audio to phone' })).toBeTruthy();

    fireEvent.press(view.getByTestId('share-briefing-audio'));
    await waitFor(() => expect(shareItem).toHaveBeenCalledWith({ title: 'My briefing', file: '/tmp/show.wav' }));

    fireEvent.press(view.getByTestId('keep-briefing-audio'));
    await waitFor(() => expect(saveExistingFile).toHaveBeenCalledWith('/tmp/show.wav', 'My briefing.wav', 'audio/wav'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Saved', 'briefing.wav'));
    alert.mockRestore();
  });
});
