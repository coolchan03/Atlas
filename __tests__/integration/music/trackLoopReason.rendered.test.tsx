/**
 * A track that does not loop says why in the music list, so the person knows what to change.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { TrackList } from '../../../src/music/TrackList';
import type { InstrumentalTrack } from '../../../src/music/library';

const base = { path: '/x.wav', scorePath: '/x.json', mood: 'calm', sound: 'band', seconds: 30, createdAt: '2026-01-01T00:00:00.000Z' };

it('shows the reason a tune does not loop, and nothing for one that does', () => {
  const tracks = [
    { ...base, id: 'a', title: 'Open ending', loopReady: false, loopReasons: ['The ending does not return to the start.'] },
    { ...base, id: 'b', title: 'Closed', loopReady: true, loopReasons: [] },
  ] as unknown as InstrumentalTrack[];
  const noop = jest.fn();
  const screen = render(
    <TrackList tracks={tracks} busy={false} onPlay={noop} onShare={noop} onEdit={noop} onVariation={noop} onContinue={noop} onMakeLoop={noop} onDelete={noop} />,
  );
  expect(screen.getByTestId('music-loop-reason-a').props.children).toBe('The ending does not return to the start.');
  expect(screen.queryByTestId('music-loop-reason-b')).toBeNull();
  expect(screen.getByText(/Does not loop/)).toBeTruthy();
});
