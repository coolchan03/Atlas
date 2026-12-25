/** Rendered song recognition card states: honest unavailable state, opt-in, listen/stop, no match, history. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../src/theme', () => {
  const colors = {
    background: '#ffffff', surface: '#f7f7f7', surfaceLight: '#eeeeee', border: '#dddddd', text: '#111111',
    textSecondary: '#555555', textMuted: '#777777', primary: '#0077aa', error: '#b00020',
  };
  return { useTheme: () => ({ colors }), useThemedStyles: (make: (c: typeof colors) => unknown) => make(colors) };
});

import { SongRecognitionCardView, type SongRecognitionCardActions } from '../../../src/music/songRecognition/SongRecognitionCard';
import { buildSongRecognitionStatus } from '../../../src/music/songRecognition/status';
import type { CatalogManifest, SongRecognitionSnapshot } from '../../../src/music/songRecognition/types';

const CATALOG = {
  catalogId: 'test-offline-catalog', version: '1.0.0',
  license: { name: 'Test offline demo license', allowsOfflineRecognition: true },
  songs: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
} as unknown as CatalogManifest;
const READY = buildSongRecognitionStatus(CATALOG, true);
const OFF = buildSongRecognitionStatus(CATALOG, false);
const UNAVAILABLE = buildSongRecognitionStatus(null, false);

function makeActions(): jest.Mocked<SongRecognitionCardActions> {
  return {
    onToggleEnabled: jest.fn(), onListen: jest.fn(), onStop: jest.fn(),
    onToggleAmbient: jest.fn(), onClearHistory: jest.fn(),
  };
}

function makeSnapshot(overrides: Partial<SongRecognitionSnapshot> = {}): SongRecognitionSnapshot {
  return {
    status: UNAVAILABLE, enabled: false, ambient: false, phase: 'idle', message: '',
    lastResult: null, history: [], listening: false, ...overrides,
  };
}

const HISTORY_ENTRY = {
  id: 'song-a:1', songId: 'song-a', title: 'Song A', artist: 'Artist A', catalogId: 'test-offline-catalog',
  catalogVersion: '1.0.0', confidence: 0.9, matchedAt: 1_700_000_000_000,
};

describe('SongRecognitionCardView', () => {
  it('shows the honest unavailable state with no buttons or microphone controls', () => {
    const { getByTestId, getByText, queryByTestId, queryByRole } = render(
      <SongRecognitionCardView snapshot={makeSnapshot()} actions={makeActions()} />,
    );
    const card = getByTestId('song-recognition-status');
    expect(card).toBeTruthy();
    expect(getByText('Song recognition: catalog needed')).toBeTruthy();
    expect(getByText(/verified offline song catalog/)).toBeTruthy();
    expect(queryByTestId('song-recognition-enabled')).toBeNull();
    expect(queryByTestId('song-recognition-listen')).toBeNull();
    expect(queryByTestId('song-recognition-ambient')).toBeNull();
    expect(queryByRole('button')).toBeNull();
  });

  it('shows the catalog details and opt-in switch when a verified catalog is installed but off', () => {
    const actions = makeActions();
    const { getByTestId, getByText, queryByTestId } = render(
      <SongRecognitionCardView snapshot={makeSnapshot({ status: OFF, enabled: false })} actions={actions} />,
    );
    expect(getByText('Song recognition: off')).toBeTruthy();
    expect(getByTestId('song-recognition-catalog')).toBeTruthy();
    expect(getByText(/Offline catalog test-offline-catalog, version 1\.0\.0, 3 songs, license Test offline demo license\./)).toBeTruthy();
    expect(getByText('Local catalog: 3 tracks')).toBeTruthy();
    expect(getByTestId('song-recognition-catalog-status').props.children).toMatch(/Installed catalog \(verified offline\)/);
    expect(getByTestId('song-recognition-privacy').props.children).toMatch(/never saved or uploaded/);
    expect(getByTestId('song-recognition-privacy').props.children).toMatch(/Microphone test: not run automatically/);
    const toggle = getByTestId('song-recognition-enabled');
    expect(toggle.props.value).toBe(false);
    fireEvent(toggle, 'valueChange', true);
    expect(actions.onToggleEnabled).toHaveBeenCalledWith(true);
    expect(queryByTestId('song-recognition-listen')).toBeNull();
    expect(queryByTestId('song-recognition-ambient')).toBeNull();
  });

  it('offers Listen now and quiet ambient listening once the person opts in', () => {
    const actions = makeActions();
    const { getByTestId, getByText } = render(
      <SongRecognitionCardView
        snapshot={makeSnapshot({ status: READY, enabled: true, message: 'Tap Listen now with a song playing nearby.' })}
        actions={actions}
      />,
    );
    expect(getByText('Song recognition: ready')).toBeTruthy();
    expect(getByText('Tap Listen now with a song playing nearby.')).toBeTruthy();
    fireEvent.press(getByTestId('song-recognition-listen'));
    expect(actions.onListen).toHaveBeenCalledTimes(1);
    const ambient = getByTestId('song-recognition-ambient');
    expect(ambient.props.value).toBe(false);
    fireEvent(ambient, 'valueChange', true);
    expect(actions.onToggleAmbient).toHaveBeenCalledWith(true);
  });

  it('offers Stop while listening and stops on press', () => {
    const actions = makeActions();
    const { getByTestId, queryByTestId } = render(
      <SongRecognitionCardView
        snapshot={makeSnapshot({ status: READY, enabled: true, listening: true, phase: 'listening', message: 'Listening for a song…' })}
        actions={actions}
      />,
    );
    expect(queryByTestId('song-recognition-listen')).toBeNull();
    fireEvent.press(getByTestId('song-recognition-stop'));
    expect(actions.onStop).toHaveBeenCalledTimes(1);
  });

  it('shows an explicit no-match message and no match box', () => {
    const { getByTestId, queryByTestId } = render(
      <SongRecognitionCardView
        snapshot={makeSnapshot({
          status: READY, enabled: true, phase: 'no-match', message: 'No match found in the offline catalog. Try again with the song playing clearly.',
          lastResult: { matched: false, catalogId: 'test-offline-catalog', reason: 'no-match', score: 0, confidence: 0 },
        })}
        actions={makeActions()}
      />,
    );
    expect(getByTestId('song-recognition-message').props.children).toMatch(/No match found/);
    expect(queryByTestId('song-recognition-match')).toBeNull();
    expect(queryByTestId('song-recognition-history')).toBeNull();
  });

  it('shows the matched song and history, and clears history on request', () => {
    const actions = makeActions();
    const { getByTestId, getByText } = render(
      <SongRecognitionCardView
        snapshot={makeSnapshot({
          status: READY, enabled: true, phase: 'matched', message: 'Heard: Song A by Artist A.',
          lastResult: { matched: true, catalogId: 'test-offline-catalog', score: 55, confidence: 0.82, songId: 'song-a', title: 'Song A', artist: 'Artist A', album: 'Album A' },
          history: [HISTORY_ENTRY],
        })}
        actions={actions}
      />,
    );
    const match = getByTestId('song-recognition-match');
    expect(match).toBeTruthy();
    expect(getByText('Song A')).toBeTruthy();
    expect(getByText('Artist A')).toBeTruthy();
    expect(getByText('Matched offline from the local catalog.')).toBeTruthy();
    expect(getByTestId('song-recognition-history-song-a:1')).toBeTruthy();
    expect(getByText('Song A - Artist A')).toBeTruthy();
    fireEvent.press(getByTestId('song-recognition-clear-history'));
    expect(actions.onClearHistory).toHaveBeenCalledTimes(1);
  });

  it('labels the bundled five-track sample with catalog size, license, update date, attribution and privacy (AG-022)', () => {
    const bundled = require('../../../src/music/songRecognition/bundledCatalog').loadBundledCatalog();
    const status = buildSongRecognitionStatus(bundled, false);
    const view = render(<SongRecognitionCardView snapshot={makeSnapshot({ status, enabled: false })} actions={makeActions()} />);
    expect(view.getByText('Sample local catalog: five tracks')).toBeTruthy();
    expect(view.getByTestId('song-recognition-catalog').props.children).toMatch(/5 songs, license CC0 1\.0 Universal \(Public Domain Dedication\)/);
    expect(view.getByTestId('song-recognition-catalog-status').props.children).toMatch(/Bundled sample catalog \(verified offline; matches only the sample songs\) · Updated 2026-12-25 · CC0-1\.0/);
    expect(view.getByTestId('song-recognition-attribution').props.children).toMatch(/CC0 1\.0 public domain\. Credit is not required\. Tracks by Komiku/);
    expect(view.getByTestId('song-recognition-privacy').props.children).toMatch(/matching runs on this device; microphone audio is never saved or uploaded/);
    expect(view.getByTestId('song-recognition-privacy').props.children).toMatch(/Microphone test: not run automatically/);
    // Off until the person opts in: no listening controls yet.
    expect(view.queryByTestId('song-recognition-listen')).toBeNull();
  });

  it('shows a permission-denied message without claiming a match', () => {
    const { getByTestId, queryByTestId } = render(
      <SongRecognitionCardView
        snapshot={makeSnapshot({ status: READY, enabled: true, phase: 'permission-denied', message: 'Microphone permission was denied. Song recognition stays off.' })}
        actions={makeActions()}
      />,
    );
    expect(getByTestId('song-recognition-message').props.children).toMatch(/permission was denied/);
    expect(queryByTestId('song-recognition-match')).toBeNull();
  });
});
