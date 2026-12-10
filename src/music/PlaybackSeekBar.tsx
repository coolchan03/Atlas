import React, { useEffect, useState } from 'react';
import { instrumentalPlayer } from './backgroundPlayer';
import { StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';

/** Where the playing track is, in seconds, refreshed twice a second while it plays (0 when nothing plays). Shared by every player view. */
export function usePlaybackPosition(playing: boolean): number {
  const [position, setPosition] = useState(0);
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => setPosition(instrumentalPlayer.position()), 500);
    return () => clearInterval(timer);
  }, [playing]);
  return position;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Seek bar for the in-app music player. Shows where the track is and lets the person jump to a point. A track with no length
 * (live or white noise) shows "Live" instead of a bar. While the finger is on the bar, the thumb follows the finger, not the clock.
 */
export function PlaybackSeekBar({ position, duration, onSeek }: { position: number; duration: number; onSeek: (seconds: number) => void }) {
  const { colors } = useTheme();
  const [drag, setDrag] = useState<number | null>(null);
  if (duration <= 0) {
    return <Text style={[styles.meta, { color: colors.textSecondary }]} testID="music-seek-live">Live</Text>;
  }
  const shown = drag ?? Math.min(position, duration);
  return (
    <View style={styles.row} testID="music-seek">
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{clock(shown)}</Text>
      <Slider
        testID="music-seek-slider"
        style={styles.slider}
        minimumValue={0}
        maximumValue={duration}
        value={shown}
        onValueChange={setDrag}
        onSlidingComplete={(v) => { setDrag(null); onSeek(v); }}
        minimumTrackTintColor={colors.primary}
        maximumTrackTintColor={colors.surfaceLight}
        thumbTintColor={colors.primary}
      />
      <Text style={[styles.meta, { color: colors.textSecondary }]}>{clock(duration)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  slider: { flex: 1, height: 36 },
  meta: { ...TYPOGRAPHY.meta, minWidth: 40, textAlign: 'center' },
});
