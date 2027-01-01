import React from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { instrumentalPlayer, useMusicPlayback } from '../../music/backgroundPlayer';
import { useMusicLibrary } from '../../music/library';
import { widgetStyles as w } from './widgetStyles';
import { PlaybackSeekBar, usePlaybackPosition } from '../../music/PlaybackSeekBar';
import { whatToTry } from '../../utils/whatToTry';
import { ICON_BUTTON } from '../../constants/touch';

/** Functional in-app widget; audio graph survives Home -> Chat -> Studio navigation. */
export function MusicPlayerWidget({ openStudio }: { openStudio: () => void }) {
  const { colors } = useTheme();
  const playback = useMusicPlayback();
  const tracks = useMusicLibrary((s) => s.tracks);
  const looping = useMusicLibrary((s) => s.loop);
  const position = usePlaybackPosition(playback.playing);
  const toggle = async () => {
    try {
      if (playback.playing) instrumentalPlayer.pause();
      else if (playback.paused) await instrumentalPlayer.resume();
      else if (playback.current) await instrumentalPlayer.play(playback.current);
      else if (tracks.length) await instrumentalPlayer.play(tracks[0]);
      else openStudio();
    } catch (e: any) { Alert.alert('Music playback', whatToTry(e)); }
  };
  const next = () => instrumentalPlayer.next().catch((e: any) => Alert.alert('Music playback', whatToTry(e)));
  return (
    <View testID="home-music-player-widget" style={[w.card, { borderColor: colors.border }]}>
      <Text style={[w.title, { color: colors.text }]} numberOfLines={1}>{playback.current?.title || 'Instrumental music'}</Text>
      <Text style={[w.detail, { color: colors.textSecondary }]}>{playback.playing ? `Playing${looping ? ', looping' : ''}` : playback.paused ? 'Paused' : `${tracks.length} saved track${tracks.length === 1 ? '' : 's'}`}</Text>
      <Text testID="home-music-song-catalog" style={[w.detail, { color: colors.textMuted }]}>Now Playing: sample local catalog, five tracks (CC0). Matching runs on this device; microphone audio is not saved or uploaded.</Text>
      {!!playback.current && <PlaybackSeekBar position={position} duration={playback.current.seconds ?? 0} onSeek={(s) => instrumentalPlayer.seek(s)} />}
      <View style={w.actions}>
        <TouchableOpacity style={ICON_BUTTON} testID="widget-music-toggle" onPress={toggle} accessibilityRole="button" accessibilityLabel={playback.playing ? 'Pause music' : 'Play music'}><Icon name={playback.playing ? 'pause-circle' : 'play-circle'} size={29} color={colors.primary}/></TouchableOpacity>
        <TouchableOpacity style={ICON_BUTTON} testID="widget-music-next" onPress={next} disabled={!tracks.length} accessibilityRole="button" accessibilityLabel="Next instrumental" accessibilityState={{ disabled: !tracks.length }}><Icon name="skip-forward" size={23} color={tracks.length ? colors.text : colors.textMuted}/></TouchableOpacity>
        <TouchableOpacity testID="widget-music-open" onPress={openStudio} accessibilityRole="button" accessibilityLabel="Open Music Studio" style={w.pushRight}><Text style={{ color: colors.primary }}>Music Studio</Text></TouchableOpacity>
      </View>
    </View>
  );
}
