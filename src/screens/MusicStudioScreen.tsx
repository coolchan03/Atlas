import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { ScreenHeader } from '../components/ScreenHeader';
import { RadioPanel } from '../radio/RadioPanel';
import { useTheme } from '../theme';
import { useMusicLibrary, deleteInstrumentalTrack, type InstrumentalTrack } from '../music/library';
import { instrumentalPlayer, useMusicPlayback } from '../music/backgroundPlayer';
import { PlaybackSeekBar, usePlaybackPosition } from '../music/PlaybackSeekBar';
import { shareItem } from '../utils/shareItem';
import { STYLES, composeStyled, type Energy, type StyleMood } from '../music/styles';
import { POPULAR, styleFromText } from '../music/simple';
import type { MusicScore } from '../music/composition';
import { saveAmbient, saveInstrumental, scoreSeconds } from '../music/saveTrack';
import { composeContinuation, composeMusic, composeVariation } from '../music/composerAgent';
import { retryUntilLoops } from '../music/loopRetry';
import RNFS from 'react-native-fs';
import { pick as pickFiles, types } from '@react-native-documents/picker';
import { resolvePickedFileUri } from '../utils/resolvePickedFileUri';
import { fromBase64 } from '../music/soundfontFiles';
import { fromMidi } from '../music/midiImport';
import { SoundfontCard } from '../music/SoundfontCard';
import { buildPreset } from '../music/presets';
import { MakePanel, type MakeChoices, type Maker } from '../music/MakePanel';
import { TrackList } from '../music/TrackList';
import { AMBIENT, type AmbientKind } from '../music/ambient';
import { SPACING , FONT_SIZE } from '../constants';
import { whatToTry } from '../utils/whatToTry';
import { SongRecognitionCard } from '../music/songRecognition/SongRecognitionCard';


/** The two halves of Music Studio: making a track, and the AI radio. */
function ModeTabs({ mode, onChange }: { mode: 'make' | 'radio'; onChange: (m: 'make' | 'radio') => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.modes}>
      {([['make', 'Make music'], ['radio', 'AI radio']] as const).map(([id, label]) => (
        <TouchableOpacity key={id} onPress={() => onChange(id)} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected: mode === id }} testID={`studio-mode-${id}`}
          style={[styles.option, { borderColor: mode === id ? colors.primary : colors.border }]}>
          <Text style={{ color: mode === id ? colors.primary : colors.textSecondary }}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** Makes original instrumental music in a chosen style, played by a small band, entirely on the phone. */
function MakeMusic() {
  const wide = useWideLayout(1100);
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const [prompt, setPrompt] = useState('');
  const [mood, setMood] = useState<StyleMood>('focus');
  const [energy, setEnergy] = useState<Energy>('medium');
  const [duration, setDuration] = useState<number>(60);
  const [variant, setVariant] = useState(0);
  const [maker, setMaker] = useState<Maker>('ai');
  const [instruments, setInstruments] = useState<string[]>([]);
  const [noise, setNoise] = useState<AmbientKind>(AMBIENT[0].id);
  const [busy, setBusy] = useState(false);
  const [score, setScore] = useState<MusicScore | null>(null);
  const [selected, setSelected] = useState('');
  // What the system is doing right now, in words, from the first tap until the sound is playing.
  const [status, setStatus] = useState('');
  const tracks = useMusicLibrary((s) => s.tracks);
  const looping = useMusicLibrary((s) => s.loop);
  const volume = useMusicLibrary((s) => s.volume);
  const playback = useMusicPlayback();
  const activeTrack = tracks.find((t) => t.id === selected) || tracks.find((t) => t.id === playback.current?.id) || null;
  const playing = playback.playing;
  const position = usePlaybackPosition(playing);
  const play = async (track: InstrumentalTrack) => {
    try { await instrumentalPlayer.play(track); }
    catch (error: any) { Alert.alert('Playback failed', whatToTry(error)); }
  };
  const saveScore = async (next: MusicScore, by?: string, seconds = duration): Promise<void> => {
    const track = await saveInstrumental(next, { mood, seconds, by, onStep: setStatus });
    setSelected(track.id);
    setScore(next);
    setStatus('Starting the player…');
    await play(track); // Crossfades if another track is playing; navigation does not stop it.
  };
  /** Makes a track: the tune for this style, energy and variant, played by the style's band. */
  const make = async (next: { mood?: StyleMood; variant?: number } = {}) => {
    if (busy) return;
    const useMood = next.mood ?? mood; const useVariant = next.variant ?? variant;
    setBusy(true);
    setStatus(`Writing a ${STYLES[useMood].label} tune…`);
    try { await saveScore(composeStyled(prompt, useMood, { variant: useVariant, energy })); }
    catch (error: any) { Alert.alert('Could not make the music', whatToTry(error)); }
    finally { setBusy(false); setStatus(''); }
  };
  /** The hidden composer writes the tune with the on-phone AI and a long list of instruments; the built-in composer steps in if it cannot. */
  const askComposer = async () => {
    if (busy) return;
    setBusy(true);
    setStatus('Asking the AI composer to write the score (this can take a minute or two)…');
    try {
      const composed = await composeMusic(`${prompt} ${STYLES[mood].label}`.trim(), { seconds: duration, style: mood, instruments, onProgress: (detail) => setStatus(`${detail[0].toUpperCase()}${detail.slice(1)}…`) });
      setStatus(composed.via === 'composer' ? 'The composer wrote the score. Checking it against the key and chords…' : 'The AI could not write a usable score; using the built-in composer…');
      await saveScore(composed.score, composed.via === 'composer' ? 'Atlantis composer' : 'built-in composer');
      if (composed.via === 'built-in') Alert.alert('Made with the built-in composer', `${composed.note}${composed.diagnostics?.fallbackReason ? '\n\nWhy: '.concat(String(composed.diagnostics.fallbackReason)) : ''}`);
    } catch (error: any) { Alert.alert('Could not make the music', whatToTry(error)); }
    finally { setBusy(false); setStatus(''); }
  };
  /** Brings in a standard MIDI file: it becomes a saved track that can be played, edited, varied and extended like any other. */
  const importMidi = async () => {
    if (busy) return;
    try {
      const [file] = await pickFiles({ type: [types.allFiles], allowMultiSelection: false });
      if (!file) return;
      setBusy(true); setStatus('Reading the MIDI file…');
      const local = await resolvePickedFileUri(file.uri, file.name || 'tune.mid');
      const imported = fromMidi(fromBase64(await RNFS.readFile(local.replace(/^file:\/\//, ''), 'base64')), file.name || '');
      await saveScore(imported, 'imported MIDI file', scoreSeconds(imported));
    } catch (error: any) {
      if (!/cancel/i.test(whatToTry(error)) && error?.code !== 'OPERATION_CANCELED') Alert.alert('Could not bring in the MIDI file', whatToTry(error));
    } finally { setBusy(false); setStatus(''); }
  };
  /** A saved tune followed by a new contrasting section, saved as a new track. */
  const extendTune = async (track: InstrumentalTrack) => {
    if (busy) return;
    setBusy(true);
    setStatus(`Asking the AI composer for a next section of "${track.title}" (this can take a minute or two)…`);
    try {
      const saved = JSON.parse(await RNFS.readFile(track.scorePath, 'utf8'));
      if (!Array.isArray(saved?.notes) || !saved.notes.length) throw new Error('This track has no notes to continue.');
      const style = (STYLES[track.mood as StyleMood] ? track.mood : mood) as StyleMood;
      const composed = await composeContinuation(saved as MusicScore, { mood: style });
      await saveScore(composed.score, 'Atlantis composer', scoreSeconds(composed.score));
    } catch (error: any) { Alert.alert('Could not extend the tune', whatToTry(error)); }
    finally { setBusy(false); setStatus(''); }
  };
  /** A variation of a saved tune: same key and chords, a new melody, written by the composer from the saved score. */
  const makeLoop = async (track: InstrumentalTrack) => {
    if (busy) return;
    setBusy(true);
    setStatus(`Trying new versions of "${track.title}" until one loops (up to three)…`);
    try {
      const saved = JSON.parse(await RNFS.readFile(track.scorePath, 'utf8'));
      if (!Array.isArray(saved?.notes) || !saved.notes.length) throw new Error('This track has no notes to change.');
      const style = (STYLES[track.mood as StyleMood] ? track.mood : mood) as StyleMood;
      const result = await retryUntilLoops(async () => (await composeVariation(saved as MusicScore, { mood: style, seconds: track.seconds })).score, 3);
      await saveScore(result.score, 'loop retry', scoreSeconds(result.score));
      if (!result.report.loopReady) Alert.alert('Still does not loop', `None of ${result.attempts} versions passed. The closest one was saved.\n\n${result.report.reasons.join('\n')}`);
    } catch (error: any) { Alert.alert('Could not make it loop', whatToTry(error)); }
    finally { setBusy(false); setStatus(''); }
  };
  const makeVariation = async (track: InstrumentalTrack) => {
    if (busy) return;
    setBusy(true);
    setStatus(`Asking the AI composer for a variation of "${track.title}" (this can take a minute or two)…`);
    try {
      const saved = JSON.parse(await RNFS.readFile(track.scorePath, 'utf8'));
      if (!Array.isArray(saved?.notes) || !saved.notes.length) throw new Error('This track has no notes to vary (background sounds cannot be varied).');
      const style = (STYLES[track.mood as StyleMood] ? track.mood : mood) as StyleMood;
      const composed = await composeVariation(saved as MusicScore, { mood: style, seconds: track.seconds });
      await saveScore(composed.score, composed.via === 'composer' ? 'Atlantis composer' : 'built-in composer', scoreSeconds(composed.score));
      if (composed.via === 'built-in') Alert.alert('Made with the built-in composer', `${composed.note}${composed.diagnostics?.fallbackReason ? '\n\nWhy: '.concat(String(composed.diagnostics.fallbackReason)) : ''}`);
    } catch (error: any) { Alert.alert('Could not make a variation', whatToTry(error)); }
    finally { setBusy(false); setStatus(''); }
  };
  /** Makes a background sound (white noise, rain...) and plays it on a loop. */
  const makeAmbientTrack = async (kind: AmbientKind) => {
    if (busy) return;
    setBusy(true);
    try {
      const track = await saveAmbient(kind, 90, setStatus);
      setSelected(track.id);
      useMusicLibrary.getState().setLoop(true);
      setStatus('Starting the player…');
      await play(track);
    } catch (error: any) { Alert.alert('Could not make the sound', whatToTry(error)); }
    finally { setBusy(false); setStatus(''); }
  };
  const another = () => { setVariant(variant + 1); return make({ variant: variant + 1 }); };
  const surprise = () => {
    const pick = POPULAR[Math.floor(Math.random() * POPULAR.length)];
    setMood(pick); setVariant(0); return make({ mood: pick, variant: 0 });
  };
  const describe = (text: string) => {
    setPrompt(text);
    const found = styleFromText(text);
    if (found) { setMood(found); setVariant(0); }
  };

  const togglePlayer = async () => {
    if (playback.playing) { instrumentalPlayer.pause(); return; }
    if (playback.paused && playback.current?.id === activeTrack?.id) {
      try { await instrumentalPlayer.resume(); } catch (e: any) { Alert.alert('Could not resume', whatToTry(e)); }
      return;
    }
    if (activeTrack) await play(activeTrack);
  };
  const changeVolume = (delta: number) => instrumentalPlayer.setVolume(Math.round((volume + delta) * 10) / 10);
  const remove = (track: InstrumentalTrack) => Alert.alert('Delete instrumental?', `Permanently delete ${track.title} from this device?`, [
    { text: 'Cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => {
      if (playback.current?.id === track.id) instrumentalPlayer.stop();
      deleteInstrumentalTrack(track).catch((e) => Alert.alert('Could not delete', whatToTry(e)));
      if (selected === track.id) setSelected('');
    } },
  ]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const useSoundfont = useMusicLibrary((st) => st.useSoundfont);
  const consoleChoice = useMusicLibrary((st) => st.consoleSound);
  const soundfont = useMusicLibrary((st) => st.soundfont);
  const background = useMusicLibrary((st) => st.background);
  const choices: MakeChoices = { prompt, mood, energy, seconds: duration, maker, instruments, noise, sound: consoleChoice ?? (useSoundfont && soundfont ? 'soundfont' : 'synth') };
  const change = (patch: Partial<MakeChoices>) => {
    if (patch.prompt !== undefined) describe(patch.prompt);
    if (patch.mood !== undefined) { setMood(patch.mood); setVariant(0); }
    if (patch.energy !== undefined) setEnergy(patch.energy);
    if (patch.seconds !== undefined) setDuration(patch.seconds);
    if (patch.maker !== undefined) setMaker(patch.maker);
    if (patch.instruments !== undefined) setInstruments(patch.instruments);
    if (patch.noise !== undefined) setNoise(patch.noise);
    if (patch.sound !== undefined) {
      const { setUseSoundfont, setConsole } = useMusicLibrary.getState();
      setConsole(patch.sound === 'synth' || patch.sound === 'soundfont' ? null : patch.sound);
      setUseSoundfont(patch.sound === 'soundfont');
    }
  };
  const makeIt = () => (maker === 'ai' ? askComposer() : maker === 'quick' ? make() : makeAmbientTrack(noise));
  return (
      <ScrollView contentContainerStyle={[styles.body, wide.column]}>
        <MakePanel choices={choices} onChange={change} soundfontName={soundfont?.name} busy={busy} onMake={makeIt} onSurprise={surprise} onImport={() => { void importMidi(); }} onOwn={(id) => { const start = buildPreset(id); if (start) navigation.navigate('ScoreEditor', { score: start }); }} />
        {!!status && <View style={styles.statusRow} testID="music-status"><ActivityIndicator color={colors.primary} /><Text style={[styles.statusText, { color: colors.text }]}>{status}</Text></View>}
        {!!playback.error && <Text style={{ color: colors.error }} testID="music-playback-error">{playback.error}</Text>}

        <View style={[styles.result, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="music-persistent-player">
          <Text style={[styles.title, { color: colors.text }]}>Now playing</Text>
          <Text style={{ color: colors.textSecondary }}>{playback.current?.title || 'Choose or make a track'}</Text>
          <Text style={[styles.small, { color: colors.textSecondary }]} testID="music-player-state">{playerStateText(playback, looping)}</Text>
          {!!playback.current && <PlaybackSeekBar position={position} duration={playback.current.seconds ?? 0} onSeek={(s) => instrumentalPlayer.seek(s)} />}
          <SongRecognitionCard />
          <View style={styles.options}>
            <TouchableOpacity style={[styles.action, { borderColor: colors.primary }]} onPress={() => instrumentalPlayer.previous().catch((e) => Alert.alert('Playback', whatToTry(e)))} disabled={!activeTrack} accessibilityRole="button" accessibilityLabel="Previous instrumental" accessibilityState={{ disabled: !activeTrack }} testID="music-previous"><Icon name="skip-back" size={18} color={colors.primary} /></TouchableOpacity>
            <TouchableOpacity style={[styles.action, { borderColor: colors.primary }]} onPress={togglePlayer} disabled={!activeTrack} accessibilityRole="button" accessibilityLabel={playing ? 'Pause instrumental' : 'Play instrumental'} accessibilityState={{ disabled: !activeTrack, busy: playback.loading !== null }} testID="music-play-pause"><Icon name={playing ? 'pause' : 'play'} size={18} color={colors.primary} /></TouchableOpacity>
            <TouchableOpacity style={[styles.action, { borderColor: colors.primary }]} onPress={() => instrumentalPlayer.next().catch((e) => Alert.alert('Playback', whatToTry(e)))} disabled={!activeTrack} accessibilityRole="button" accessibilityLabel="Next instrumental" accessibilityState={{ disabled: !activeTrack }} testID="music-next"><Icon name="skip-forward" size={18} color={colors.primary} /></TouchableOpacity>
            <TouchableOpacity style={[styles.action, { borderColor: colors.primary }]} onPress={() => instrumentalPlayer.stop()} disabled={!activeTrack} accessibilityRole="button" accessibilityLabel="Stop instrumental" accessibilityState={{ disabled: !activeTrack }} testID="music-stop"><Icon name="square" size={18} color={colors.primary} /></TouchableOpacity>
          </View>
        </View>

        {!!score && <View style={[styles.result, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="music-result">
          <Text style={[styles.title, { color: colors.text }]}>{score.title}</Text>
          <Text style={{ color: colors.textSecondary }}>{Math.round(score.bpm)} BPM · saved on this phone</Text>
          <TouchableOpacity onPress={another} disabled={busy} testID="music-another" accessibilityRole="button" accessibilityLabel="Make another version" accessibilityState={{ disabled: busy, busy }} style={[styles.action, { borderColor: colors.primary }]}><Text style={{ color: colors.primary }}>Make another version</Text></TouchableOpacity>
        </View>}

        <Text style={[styles.title, { color: colors.text }]}>My tracks ({tracks.length})</Text>
        <Text style={[styles.small, { color: colors.textMuted }]}>Tap to play. Swipe a track sideways, or press and hold it, for delete, share, edit notes, variation and continue.</Text>
        <TrackList tracks={tracks} activeId={activeTrack?.id} playingId={playback.playing ? playback.current?.id : undefined} busy={busy}
          onPlay={(t) => { setSelected(t.id); void play(t); }} onShare={(t) => { void shareItem({ title: t.title, file: t.path }); }}
          onEdit={(t) => navigation.navigate('ScoreEditor', { scorePath: t.scorePath })} onVariation={(t) => { void makeVariation(t); }} onContinue={(t) => { void extendTune(t); }} onMakeLoop={(t) => { void makeLoop(t); }} onDelete={remove} />

        <TouchableOpacity onPress={() => setSettingsOpen((v) => !v)} accessibilityRole="button" accessibilityLabel={settingsOpen ? 'Hide sound and playback settings' : 'Show sound and playback settings'} accessibilityState={{ expanded: settingsOpen }} testID="music-settings-toggle" style={styles.settingsToggle}>
          <Text style={[styles.title, { color: colors.text }]}>Sound and playback</Text>
          <Icon name={settingsOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
        </TouchableOpacity>
        {settingsOpen && (
          <View style={styles.settings} testID="music-settings">
            <View style={styles.switchRow}>
              <View style={styles.flex}><Text style={{ color: colors.text }}>Keep playing in the background</Text><Text style={[styles.small, { color: colors.textMuted }]}>The music goes on when you leave Atlantis or close it, with controls in the phone's media player.</Text></View>
              <Switch value={background} onValueChange={(on) => useMusicLibrary.getState().setBackground(on)} accessibilityLabel="Keep playing in the background" testID="music-background-toggle" />
            </View>
            <View style={styles.switchRow}>
              <Text style={[styles.flex, { color: colors.text }]}>Repeat the track</Text>
              <Switch value={looping} onValueChange={(on) => instrumentalPlayer.setLoop(on)} accessibilityLabel="Repeat the track" testID="music-loop-toggle" />
            </View>
            <View style={styles.switchRow}>
              <Text style={[styles.flex, { color: colors.text }]}>Volume {Math.round(volume * 100)}%</Text>
              <TouchableOpacity style={[styles.option, { borderColor: colors.border }]} onPress={() => changeVolume(-0.1)} disabled={volume <= 0} accessibilityRole="button" accessibilityLabel="Lower music volume" accessibilityState={{ disabled: volume <= 0 }} testID="music-volume-down"><Icon name="volume-1" size={18} color={colors.text} /></TouchableOpacity>
              <TouchableOpacity style={[styles.option, { borderColor: colors.border }]} onPress={() => changeVolume(0.1)} disabled={volume >= 1} accessibilityRole="button" accessibilityLabel="Raise music volume" accessibilityState={{ disabled: volume >= 1 }} testID="music-volume-up"><Icon name="volume-2" size={18} color={colors.text} /></TouchableOpacity>
            </View>
            <SoundfontCard />
          </View>
        )}
      </ScrollView>
  );
}

/** Music Studio: make original instrumental music in a chosen style, or switch to the AI radio, an endless station. */
export function MusicStudioScreen({ startOn }: { startOn?: 'radio' } = {}) {
  const wide = useWideLayout(1100);
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const [mode, setMode] = useState<'make' | 'radio'>(startOn ?? 'make');
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <ScreenHeader title="Music Studio" />
      <ModeTabs mode={mode} onChange={setMode} />
      <View style={styles.miniApps} testID="music-mini-app-links">
        <Text style={[styles.small, { color: colors.textSecondary }]}>More mini apps:</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Statistics" onPress={() => navigation.navigate('Statistics')} testID="music-open-statistics" style={[styles.option, { borderColor: colors.border }]}><Text style={{ color: colors.primary }}>Statistics</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Formula helper" onPress={() => navigation.navigate('Formula')} testID="music-open-formula" style={[styles.option, { borderColor: colors.border }]}><Text style={{ color: colors.primary }}>Formula helper</Text></TouchableOpacity>
      </View>
      {mode === 'radio' ? <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled"><RadioPanel /></ScrollView> : <MakeMusic />}
    </SafeAreaView>
  );
}
/** What the Now playing card says in words, including that a track is looping. */
function playerStateText(playback: { error: string | null; loading: string | null; playing: boolean; paused: boolean }, looping: boolean): string {
  if (playback.error) return 'Could not play it.';
  if (playback.loading) return playback.loading;
  if (playback.playing) return looping ? 'Playing, looping' : 'Playing';
  return playback.paused ? 'Paused' : 'Stopped';
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  modes: { flexDirection: 'row', gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm },
  miniApps: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.lg, paddingTop: SPACING.xs },
  title: { fontSize: FONT_SIZE.title, fontWeight: '400' },
  body: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl + SPACING.lg },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  option: { borderWidth: 1, borderRadius: 18, padding: SPACING.sm + SPACING.xxs, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  action: { borderWidth: 1, borderRadius: 10, padding: SPACING.md, alignItems: 'center', marginVertical: SPACING.xs, minHeight: 48, justifyContent: 'center' },
  small: { fontSize: FONT_SIZE.small },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  statusText: { flex: 1 },
  result: { borderWidth: 1, borderRadius: 10, padding: SPACING.md + SPACING.xxs, gap: SPACING.sm },
  flex: { flex: 1 },
  settingsToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: SPACING.md },
  settings: { gap: SPACING.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
});
