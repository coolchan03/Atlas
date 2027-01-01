import React, { useEffect, useRef, useState } from 'react';
import { OfflineNote } from '../components/OfflineNote';
import { NudgesCard } from '../components/NudgesCard';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '../components/ScreenBackground';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { SwipeRow } from '../components/SwipeRow';
import { useTheme, useThemedStyles } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { Button, Card } from '../components';
import { useWideLayout } from '../hooks/useWideLayout';
import { useStudyStore, type StudyResult } from '../study/engine';
import { EpisodeAudioReady } from './EpisodeAudioButtons';
import { audioFor, useEpisodeAudio } from '../atlasVoice/episodeAudioStore';
import { BRIEF_PROJECT, funFactAttempt, noFunFactMessage, parseInterests, todayKey, useBriefPrefs } from '../atlasTools/dailyBrief';
import { AVOID_SUGGESTIONS } from '../atlasTools/newsSources';
import { useStoryReview } from './BriefStorySheet';
import { listVoices } from '../atlasVoice/tts';
import { useBriefJob } from '../atlasTools/briefJob';
import { createStyles } from './DailyBriefScreen.styles';
import { PodcastVoicePicker } from '../components/PodcastVoicePicker';
import { ForceLoadModel } from '../components/ForceLoadModel';
import { useMaps } from '../atlasMaps/maps';
import { uvAdvice, type WeatherData } from '../atlasTools/weather';
import { fmtTemp, useUnits } from '../atlasTools/units';
import { ErrorState } from '../components/ErrorState';
import { OvernightAppsCard } from '../miniapp/OvernightAppsCard';
import { useShellNav } from '../design/useShellNav';
import { tabTopEdges } from '../phone/tabTopEdges';
import { ConnectButton } from '../connect/ConnectButton';

const EMPTY: never[] = [];
const LENGTHS = [3, 5, 10, 15, 20];
const fmtElapsed = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Progress while today's briefing is being made. The job lives in `useBriefJob`, so it survives leaving this page and coming back. */
function useBriefingJob(voices: number, onDone: (r: StudyResult) => void) {
  const { step, done, error, startedAt, run } = useBriefJob();
  const [now, setNow] = useState(Date.now());
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!step) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step]);
  const start = () => { void run(voices).then((r) => { if (r && mounted.current) onDone(r); }); };
  const elapsed = step ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  return { step, done, error, elapsed, start };
}

const briefAudioStyles = StyleSheet.create({ box: { marginTop: SPACING.sm }, row: { flexDirection: 'row', flexWrap: 'wrap' } });

/** The audio file made for today's briefing (by a scheduled briefing, or from the briefing page), ready to share or keep. */
const TodayAudio: React.FC<{ createdAt: number; title: string }> = ({ createdAt, title }) => {
  const { colors } = useTheme();
  const [audio, setAudio] = useState<{ path: string; seconds: number } | null>(null);
  const last = useEpisodeAudio((s) => s.last);
  useEffect(() => {
    let live = true;
    void audioFor(`${BRIEF_PROJECT}-${createdAt}`).then((a) => { if (live) setAudio(a); }).catch(() => undefined);
    return () => { live = false; };
  }, [createdAt, last]);
  if (!audio) return null;
  return (
    <View testID="brief-audio-ready" style={briefAudioStyles.box}>
      <Text style={{ color: colors.textSecondary, ...TYPOGRAPHY.bodySmall }}>{`Audio file ready, about ${Math.max(1, Math.round(audio.seconds / 60))} min.`}</Text>
      <View style={briefAudioStyles.row}><EpisodeAudioReady audio={audio} title={title} /></View>
    </View>
  );
};

/** A short spoken news show about your interests, made from real headlines of the day. */
export const DailyBriefScreen: React.FC = () => {
  const units = useUnits();
  const navigation = useNavigation<any>();
  // On the bottom bar it is a tab page (no back arrow); from the Atlas hub it is a pushed page.
  const asTab = useRoute().name === 'BriefTab';
  const { colors } = useTheme();
  const shell = useShellNav();
  const styles = useThemedStyles(createStyles);
  const wide = useWideLayout();
  const prefs = useBriefPrefs();
  const [previewing, setPreviewing] = useState(false);
  const list = useStudyStore((s) => s.saved[BRIEF_PROJECT]) || EMPTY;
  const remove = useStudyStore((s) => s.remove);
  const today = list.find((r) => todayKey(new Date(r.createdAt)) === todayKey());
  const review = useStoryReview(today);
  const [say, setSay] = useState('');
  const [avoidText, setAvoidText] = useState('');
  const [voices, setVoices] = useState(0);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const fix = useMaps((s) => s.lastFix);
  useEffect(() => { listVoices('en').then((v) => setVoices(v.length)).catch(() => undefined); }, []);
  useEffect(() => {
    if (!fix) return;
    const { fetchWeather } = require('../atlasTools/weather');
    fetchWeather(fix.lat, fix.lon).then((w: WeatherData | null) => setWeather(w)).catch(() => undefined);
  }, [fix?.lat, fix?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (at: number) => navigation.navigate('Study', { projectId: BRIEF_PROJECT, openAt: at });
  const job = useBriefingJob(voices, (r) => open(r.createdAt));

  const addInterests = () => {
    const found = parseInterests(say);
    if (!found.length) return;
    const have = new Set(prefs.interests.map((x) => x.toLowerCase()));
    prefs.setInterests([...prefs.interests, ...found.filter((f) => !have.has(f.toLowerCase()))].slice(0, 12));
    setSay('');
  };
  const addAvoid = () => {
    const found = parseInterests(avoidText);
    if (!found.length) return;
    const have = new Set(prefs.avoid.map((x) => x.toLowerCase()));
    prefs.set({ avoid: [...prefs.avoid, ...found.filter((f) => !have.has(f.toLowerCase()))].slice(0, 20) });
    setAvoidText('');
  };
  const confirmDelete = (r: StudyResult) => Alert.alert('Delete this briefing?', r.title, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => remove(BRIEF_PROJECT, r.createdAt) },
  ]);
  const chip = (on: boolean) => [styles.chip, on && styles.chipOn];
  const chipText = (on: boolean) => (on ? styles.chipTextOn : styles.chipText);

  return (
    <SafeAreaView style={styles.container} edges={asTab ? tabTopEdges(shell.kind) : ['top']}>
      <ScreenBackground screenKey="DailyBrief" />
      <View style={styles.header}>
        {!asTab && (
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back">
            <Icon name="arrow-left" size={20} color={colors.text} />
          </TouchableOpacity>
        )}
        <Text style={styles.title} accessibilityRole="header">Daily briefing</Text>
        <ConnectButton />
      </View>
      <ScrollView contentContainerStyle={[styles.content, wide.column]} keyboardShouldPersistTaps="handled">
        <OfflineNote what="the daily briefing" />
        <Card
          title={today ? today.title : "Today's news, read to you"}
          subtitle={[new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), today?.minutes && `about ${today.minutes} min`].filter(Boolean).join(' · ')}
          testID="brief-today-card"
        >
          {!today && (
            <Text style={styles.desc}>
              Real headlines from the last two days on your interests, one story at a time, with the outlet named.
              Press releases and ads are left out. With no internet you get an offline edition from your library.
            </Text>
          )}
          {job.step ? (
            <View testID="brief-progress">
              <View style={styles.progressRow}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.progressText}>{job.step}</Text>
                <Text style={styles.meta}>{fmtElapsed(job.elapsed)}</Text>
              </View>
              {job.done.map((d, i) => (
                <View key={`${i}-${d}`} style={styles.doneStep}>
                  <Icon name="check" size={14} color={colors.textMuted} />
                  <Text style={styles.meta} numberOfLines={1}>{d}</Text>
                </View>
              ))}
              <Text style={styles.desc}>This takes a few minutes on a phone. Keep Atlantis open.</Text>
            </View>
          ) : (
            <View style={styles.actions}>
              {today && <Button title="Listen to today's briefing" onPress={() => open(today.createdAt)} icon={<Icon name="play" size={16} color={colors.background} />} testID="brief-listen" />}
              {today && <Button title="Read as newspaper" variant="outline" onPress={() => navigation.navigate('BriefingPaper', { createdAt: today.createdAt })} icon={<Icon name="file-text" size={16} color={colors.primary} />} testID="brief-read" />}
              <Button
                title={today ? 'Make a fresh one' : "Make today's briefing"}
                variant={today ? 'outline' : 'primary'}
                onPress={job.start}
                testID="brief-make"
              />
            </View>
          )}
          {!!job.error && <ErrorState message={job.error} retry={{ label: 'Try again', onPress: job.start }} />}
          {today && <TodayAudio createdAt={today.createdAt} title={today.title ?? 'Daily briefing'} />}
        </Card>

        <OvernightAppsCard />

        {weather && (
          <Card title="Weather" subtitle={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })} testID="brief-weather">
            <View style={styles.chips}>
              <View style={styles.weatherRow}>
                <Icon name="thermometer" size={14} color={colors.textSecondary} />
                <Text style={styles.meta}>{fmtTemp(weather.tempMaxC, units.temp)} / {fmtTemp(weather.tempMinC, units.temp)}</Text>
              </View>
              <View style={styles.weatherRow}>
                <Icon name="cloud" size={14} color={colors.textSecondary} />
                <Text style={styles.meta}>{weather.description}</Text>
              </View>
              {weather.precipProbPct > 10 && (
                <View style={styles.weatherRow}>
                  <Icon name="droplet" size={14} color={colors.textSecondary} />
                  <Text style={styles.meta}>{weather.precipProbPct}% rain</Text>
                </View>
              )}
              <View style={styles.weatherRow}>
                <Icon name="sun" size={14} color={colors.textSecondary} />
                <Text style={styles.meta}>UV {weather.uvMax}: {weather.uvWarning}</Text>
              </View>
            </View>
            <Text style={[styles.desc, styles.descGap]}>{uvAdvice(weather.uvMax)}</Text>
            {weather.tomorrow && (
              <Text style={[styles.desc, styles.descGapSmall]}>Tomorrow: {weather.tomorrow.description}, {fmtTemp(weather.tomorrow.tempMaxC, units.temp)} / {fmtTemp(weather.tomorrow.tempMinC, units.temp)}, UV {weather.tomorrow.uvMax}</Text>
            )}
          </Card>
        )}

        {!!today?.headlines?.length && (
          <Card title="Today's headlines" subtitle="The stories this briefing was made from. Tap one to read it." testID="brief-headlines">
            {today.headlines.map((h, i) => (
              <View key={`${i}-${h.title}`} style={styles.headline}>
                {h.url ? (
                  <TouchableOpacity
                    style={styles.headlineMain}
                    testID={`brief-headline-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${h.title}. Opens in your browser`}
                    onPress={() => { void Linking.openURL(h.url as string).catch(() => undefined); }}
                  >
                    <View style={styles.headlineText}>
                      <Text style={styles.body}>{h.title}</Text>
                      <Text style={styles.meta}>
                        {[h.source, h.interest, h.date && new Date(h.date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Icon name="external-link" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : (
                  <View style={styles.headlineMain} testID={`brief-headline-${i}`}>
                    <View style={styles.headlineText}>
                      <Text style={styles.body}>{h.title}</Text>
                      <Text style={styles.meta}>
                        {[h.source, h.interest, h.date && new Date(h.date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  </View>
                )}
                <TouchableOpacity
                  style={styles.notForMe}
                  accessibilityRole="button"
                  onPress={() => review.open(i)}
                  testID={`brief-notforme-${i}`}
                  accessibilityLabel={`Not for me: ${h.title}`}
                >
                  <Icon name="eye-off" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
            ))}
          </Card>
        )}

        {review.element}

        <ForceLoadModel testID="brief-force-load" />

        <Card title="Your interests" subtitle="Broad ones (U.S., world, business, tech, science, health, sports) use top-story sections; anything else is searched.">
          <View style={styles.chips}>
            {prefs.interests.map((it) => (
              <TouchableOpacity key={it} accessibilityRole="button" onPress={() => prefs.setInterests(prefs.interests.filter((x) => x !== it))} style={chip(false)} accessibilityLabel={`Remove ${it}`}>
                <Text style={styles.chipText}>{it}</Text>
                <Icon name="x" size={13} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
            {!prefs.interests.length && <Text style={styles.meta}>None yet. Add some below.</Text>}
          </View>
          <TextInput value={say} onChangeText={setSay} onSubmitEditing={addInterests} returnKeyType="done"
            placeholder="e.g. United States, international news, the Chicago Bears"
            placeholderTextColor={colors.textMuted} multiline blurOnSubmit style={styles.input} testID="brief-interest-input"
            accessibilityLabel="News interests" />
          <View style={styles.actions}>
            <Button title="Add" size="small" variant="secondary" onPress={addInterests} disabled={!say.trim()} />
          </View>
          <Text style={styles.meta}>Your interests are sent as search words to Google News and Bing News. Everything else stays on the phone.</Text>
        </Card>

        <Card title="Topics to avoid" subtitle="Stories about these are left out, even inside your interests.">
          <View style={styles.chips}>
            {prefs.avoid.map((it) => (
              <TouchableOpacity key={it} accessibilityRole="button" onPress={() => prefs.set({ avoid: prefs.avoid.filter((x) => x !== it) })} style={chip(false)} accessibilityLabel={`Stop avoiding ${it}`}>
                <Text style={styles.chipText}>{it}</Text>
                <Icon name="x" size={13} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
            {!prefs.avoid.length && <Text style={styles.meta}>Nothing avoided yet.</Text>}
          </View>
          {AVOID_SUGGESTIONS.some((s) => !prefs.avoid.some((a) => a.toLowerCase() === s.toLowerCase())) && (
            <>
              <Text style={styles.meta}>Tap to leave out a whole kind of story:</Text>
              <View style={styles.chips}>
                {AVOID_SUGGESTIONS.filter((s) => !prefs.avoid.some((a) => a.toLowerCase() === s.toLowerCase())).map((s) => (
                  <TouchableOpacity key={s} accessibilityRole="button" onPress={() => prefs.set({ avoid: [...prefs.avoid, s].slice(0, 20) })} style={chip(false)}
                    testID={`brief-avoid-${s.toLowerCase().replace(/\s+/g, '-')}`} accessibilityLabel={`Avoid ${s}`}>
                    <Icon name="plus" size={13} color={colors.textMuted} />
                    <Text style={styles.chipText}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}
          <TextInput value={avoidText} onChangeText={setAvoidText} onSubmitEditing={addAvoid} returnKeyType="done"
            placeholder="e.g. sports, celebrity gossip, crypto"
            placeholderTextColor={colors.textMuted} blurOnSubmit style={styles.input} testID="brief-avoid-input"
            accessibilityLabel="Topics to avoid" />
          <View style={styles.actions}>
            <Button title="Avoid" size="small" variant="secondary" onPress={addAvoid} disabled={!avoidText.trim()} testID="brief-avoid-add" />
          </View>
        </Card>

        <Card title="Show options">
          <Text style={styles.sectionLabel}>Length</Text>
          <View style={styles.chips}>
            {LENGTHS.map((m) => (
              <TouchableOpacity key={m} accessibilityRole="button" accessibilityState={{ selected: prefs.minutes === m }} accessibilityLabel={`${m} minutes`} onPress={() => prefs.set({ minutes: m })} style={chip(prefs.minutes === m)}>
                <Text style={chipText(prefs.minutes === m)}>{m} min</Text>
              </TouchableOpacity>
            ))}
          </View>
          {voices >= 2 && (
            <>
              <Text style={styles.sectionLabel}>Hosts</Text>
              <View style={styles.chips}>
                {([1, 2] as const).map((h) => (
                  <TouchableOpacity key={h} accessibilityRole="button" accessibilityState={{ selected: prefs.hosts === h }} onPress={() => prefs.set({ hosts: h })} style={chip(prefs.hosts === h)} accessibilityLabel={"One narrator"} >
                    <Text style={chipText(prefs.hosts === h)}>{h === 1 ? 'One narrator' : 'Two hosts'}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}
          {voices >= 2 && (
            <>
              <Text style={styles.sectionLabel}>Voices</Text>
              <PodcastVoicePicker hosts={prefs.experts ? 3 : prefs.hosts} />
            </>
          )}
          {voices >= 2 && (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>An expert for each topic (the anchor hands over to them)</Text>
              <Switch accessibilityLabel="An expert for each topic (the anchor hands over to them)" value={prefs.experts} onValueChange={(v) => prefs.set({ experts: v })} testID="brief-experts" />
            </View>
          )}
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Short tunes at the start and end of the show</Text>
            <Switch accessibilityLabel="Short tunes at the start and end of the show" value={prefs.jingles !== false} onValueChange={(v) => prefs.set({ jingles: v })} testID="brief-jingles" />
          </View>
          {prefs.jingles !== false && (
            <>
              <Text style={styles.sectionLabel}>Tune volume</Text>
              <View style={styles.chips}>
                {(['quiet', 'normal', 'loud'] as const).map((v) => (
                  <TouchableOpacity key={v} accessibilityRole="button" accessibilityState={{ selected: (prefs.jingleVolume ?? 'normal') === v }} accessibilityLabel={`Jingle volume: ${v}`} testID={`brief-tune-${v}`} onPress={() => prefs.set({ jingleVolume: v })} style={chip((prefs.jingleVolume ?? 'normal') === v)}>
                    <Text style={chipText((prefs.jingleVolume ?? 'normal') === v)}>{v === 'quiet' ? 'Quiet' : v === 'normal' ? 'Normal' : 'Loud'}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}
          <Text style={styles.sectionLabel}>Playback speed</Text>
          <View style={styles.chips}>
            {([0.8, 1, 1.25] as const).map((v) => (
              <TouchableOpacity key={v} accessibilityRole="button" accessibilityState={{ selected: (prefs.speed ?? 1) === v }} accessibilityLabel={`Speech speed: ${v === 0.8 ? 'slower' : v === 1 ? 'normal' : 'faster'}`} testID={`brief-speed-${v}`} onPress={() => prefs.set({ speed: v })} style={chip((prefs.speed ?? 1) === v)}>
                <Text style={chipText((prefs.speed ?? 1) === v)}>{v === 0.8 ? 'Slower' : v === 1 ? 'Normal' : 'Faster'}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Fun facts (offline library or online Wikipedia)</Text>
            <Switch accessibilityLabel="Fun facts (offline library or online Wikipedia)" value={prefs.funFacts} onValueChange={(v) => prefs.set({ funFacts: v })} />
          </View>
          {prefs.funFacts && prefs.interests.length > 0 && (
            <TouchableOpacity testID="brief-fact-preview" accessibilityRole="button" accessibilityLabel="Preview a fun fact" accessibilityState={{ disabled: previewing, busy: previewing }} disabled={previewing} onPress={async () => {
              setPreviewing(true);
              const result = await funFactAttempt(prefs.interests).catch((): Awaited<ReturnType<typeof funFactAttempt>> => ({ kind: 'none', why: 'offline', tried: [] }));
              setPreviewing(false);
              Alert.alert(result.kind === 'found' ? `A fun fact about ${result.fact.topic}` : 'No fun fact found', result.kind === 'found' ? `From ${result.fact.page}\n\n${result.fact.text}` : noFunFactMessage(result));
            }}>
              <Text style={styles.link}>{previewing ? 'Looking…' : 'Preview a fun fact (press again for another)'}</Text>
            </TouchableOpacity>
          )}
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Read each full article (more detail, slower)</Text>
            <Switch accessibilityLabel="Read each full article" value={prefs.deep} onValueChange={(v) => prefs.set({ deep: v })} />
          </View>
        </Card>

        <Card title="Extra lines in the briefing" subtitle="Things the show adds when they apply to you.">
          <NudgesCard group="Daily briefing lines" bare />
        </Card>

        {list.length > 0 && (
          <Card title="Earlier briefings" subtitle="Swipe one sideways, or press and hold it, for delete.">
            {list.map((r) => (
              <SwipeRow key={r.createdAt} title={r.title} testID={`brief-${r.createdAt}`} onPress={() => open(r.createdAt)}
                actions={[{ id: 'delete', label: 'Delete', icon: 'trash-2', destructive: true, onPress: () => confirmDelete(r) }, { id: 'listen', label: 'Listen', icon: 'play', onPress: () => open(r.createdAt) }]}>
                <View style={[styles.headline, styles.earlier]}>
                  <Icon name="radio" size={18} color={colors.primary} />
                  <View style={styles.headlineText}>
                    <Text style={styles.body}>{r.title}</Text>
                    <Text style={styles.meta}>{[new Date(r.createdAt).toLocaleString(), r.minutes && `about ${r.minutes} min`].filter(Boolean).join(' · ')}</Text>
                  </View>
                </View>
              </SwipeRow>
            ))}
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};
