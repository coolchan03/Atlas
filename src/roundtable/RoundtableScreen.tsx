import { LiveProgressPanel, RunSummaryCard } from '../components/LiveProgressPanel';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors, ThemeShadows } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button } from '../components/Button';
import { useWideLayout } from '../hooks/useWideLayout';
import { speakAndWait, stop as stopSpeech, listVoices, keepScreenOn } from '../atlasVoice/tts';
import { castLine } from '../atlasVoice/podcastAudio';
import { shareItem } from '../utils/shareItem';
import { ROUNDTABLE_FORMATS, formatById, formatDraws, type RoundtableFormat } from './formats';
import { advance, roundtableProgressKey, hostOf, speakerIndex, newSession, playerSays, progress, transcriptText, type Session } from './engine';
import type { AnswerLength } from './types';
import type { RoundtableThinkingEffort, RoundtableThinkingMap } from './thinking';
import { prepareRoundtableSession } from './research';
import { useRoundtableLibrary } from './useRoundtableLibrary';
import { RoundtableOptions } from './RoundtableOptions';
import { RoundtableResearchPanel } from './RoundtableResearchPanel';
import { RoundtableSavedList } from './RoundtableSavedList';
import { RoundtableActions } from './RoundtableActions';
import { useRoundtables } from './store';
import { useAppStore } from '../stores/appStore';
import { createLocalRoundtable, defaultRoundtableModel } from './localModel';
import { saveEpisode } from './episode';
import { NavigationRouteContext, useNavigation } from '@react-navigation/native';
import { canDraw, illustrateScene } from './illustrate';
import { resolveDocumentPath } from '../utils/resolveDocumentPath';
import { startCodingChat } from '../chats/startCodingChat';
import { buildStarter, canStartBuilding } from './buildHandoff';
import { useProjectStore } from '../stores/projectStore';
import {
  addProjectContext, archivedProjectRoundtables, projectRoundtables, roundtableDecisionText,
  saveProjectRoundtable, saveRoundtableDecision,
} from './projectSessions';
import { ResumeRoastIntakePanel } from './ResumeRoastIntake';
import { emptyResumeRoastIntake, buildResumeRoastNotes, topicFromPosting, validateResumeRoastIntake, type ResumeRoastIntake } from './resumeRoast';
import { clearResumeRoastDraft, loadResumeRoastDraft, saveResumeRoastDraft } from './resumeRoastDraft';
import { useResumeFiles } from '../resume/resumeStore';
import { useAboutMe } from '../stores/aboutMeStore';
import { useJobs } from '../jobs/jobStore';
import { followOnContentSize, followOnLayout, followOnScroll, initialFollowState, jumpToLatest, jumpToLatestLabel, pauseFollow, type FollowState } from './followScroll';
import { RequiredPointsEditor } from './RequiredPointsEditor';
import { requiredPointStatus, type RequiredPoint } from './requiredPoints';

const clampRounds = (f: RoundtableFormat, n: number) => (Number.isFinite(n) ? Math.max(1, Math.min(f.maxRounds, Math.round(n))) : f.defaultRounds);
type Styles = ReturnType<typeof createStyles>;

/** Pick a format, a topic and how long it runs; or go back to a saved one. */
const SetupView: React.FC<{
  onStart: (s: Session) => void; onOpen: (s: Session) => void; styles: Styles; savedSessions: Session[]; savedArchived: Session[];
  projectName?: string; initialTopic?:string; initialFormat?:string; initialNotes?:string;
  onArchive: (id: string) => void; onRestore: (id: string) => void; onDelete: (id: string) => void; onRerun: (s: Session) => void;
}> = ({ onStart, onOpen, styles, savedSessions, savedArchived, projectName, initialTopic, initialFormat, initialNotes, onArchive, onRestore, onDelete, onRerun }) => {
  const { colors } = useTheme();
  const wide = useWideLayout(760);
  const [format, setFormat] = useState<RoundtableFormat>(formatById(initialFormat ?? '') ?? ROUNDTABLE_FORMATS[0]);
  const [topic, setTopic] = useState(initialTopic??'');
  const [notes, setNotes] = useState(initialNotes ?? '');
  const [rounds, setRounds] = useState((formatById(initialFormat ?? '') ?? ROUNDTABLE_FORMATS[0]).defaultRounds);
  const [roundsText, setRoundsText] = useState(String((formatById(initialFormat ?? '') ?? ROUNDTABLE_FORMATS[0]).defaultRounds));
  const [requiredPoints, setRequiredPoints] = useState<RequiredPoint[]>([]);
  const [pictures, setPictures] = useState(false);
  const [roleModels, setRoleModels] = useState<Record<string, string>>({});
  const [answerLength, setAnswerLength] = useState<AnswerLength>('standard');
  const [roleThinking, setRoleThinking] = useState<RoundtableThinkingMap>({});
  const [research, setResearch] = useState(false);
  const [intake, setIntake] = useState<ResumeRoastIntake>(emptyResumeRoastIntake);
  const draftReady = useRef(false);
  const resumeFiles = useResumeFiles((s) => s.files);
  const resumeInUseId = useResumeFiles((s) => s.inUseId);
  const about = useAboutMe((s) => s.about);
  const jobs = useJobs((s) => s.jobs);
  const models = useAppStore((s) => s.downloadedModels);
  const canIllustrate = formatDraws(format) && canDraw();
  const shown = clampRounds(format, rounds);
  const isDebate = format.id === 'debate';
  const isRoast = format.id === 'resume-roast';
  const setRoundsValue = (value: number) => { const next = clampRounds(format, value); setRounds(next); setRoundsText(String(next)); };
  const changeRoundsText = (value: string) => {
    const digits = value.replace(/[^0-9]/g, '');
    setRoundsText(digits);
    if (digits) setRounds(clampRounds(format, Number(digits)));
  };
  useEffect(() => {
    if (!isRoast) { draftReady.current = false; return undefined; }
    let alive = true;
    draftReady.current = false;
    loadResumeRoastDraft().then((saved) => {
      if (!alive) return;
      draftReady.current = true;
      if (saved) setIntake(saved);
    }).catch(() => { if (alive) draftReady.current = true; });
    return () => { alive = false; };
  }, [isRoast]);
  useEffect(() => {
    if (!isRoast || !draftReady.current) return;
    void saveResumeRoastDraft(intake).catch(() => undefined);
  }, [isRoast, intake]);
  useEffect(() => {
    if (!isRoast || intake.resumeId) return;
    const pick = resumeFiles.find((f) => f.id === resumeInUseId) ?? resumeFiles[0];
    if (pick) setIntake((prev) => (prev.resumeId ? prev : { ...prev, resumeId: pick.id }));
  }, [isRoast, intake.resumeId, resumeFiles, resumeInUseId]);
  const start = () => {
    try { defaultRoundtableModel(); } catch (e) { Alert.alert('No local model',(e as Error).message); return; }
    if (isRoast) {
      const resume = resumeFiles.find((f) => f.id === intake.resumeId) ?? null;
      const errors = validateResumeRoastIntake(intake, { resumeSelected: !!resume });
      const roastTopic = topic.trim() || topicFromPosting(intake.posting);
      if (!roastTopic) errors.push('Add a topic or a target job posting.');
      if (errors.length) { Alert.alert('Check the Resume roast details', errors.join('\n')); return; }
      const coverLetter = jobs.find((j) => j.id === intake.coverLetterJobId)?.coverLetter;
      const profile = intake.useProfile ? [about.name, about.work, about.helpWith, about.interests, about.notes].filter((part) => part.trim()).join('\n') : '';
      const finalNotes = buildResumeRoastNotes({ baseNotes: notes, intake, resume: resume ? { name: resume.name, kind: resume.kind, text: resume.text } : null, coverLetter, profile });
      draftReady.current = false;
      void clearResumeRoastDraft().catch(() => undefined);
      onStart(newSession(format, { topic: roastTopic, rounds: shown, notes: finalNotes, pictures: canIllustrate && pictures, roleModels, answerLength, roleThinking, research }));
      return;
    }
    if (!topic.trim()) { Alert.alert('Add a topic first', format.topicHint); return; }
    onStart(newSession(format, { topic, rounds: shown, notes, pictures: canIllustrate && pictures, roleModels, answerLength, roleThinking, research, ...(isDebate && requiredPoints.length ? { requiredPoints } : {}) }));
  };
  return (
    <ScrollView contentContainerStyle={[styles.body, wide.column]} keyboardShouldPersistTaps="handled" testID="roundtable-setup">
      <Text style={styles.hint}>Different roles take turns on your phone's model: they argue, build, attack, teach or play a story with you. Everything stays on the phone.</Text>
      {!!projectName && <Text style={styles.hint} testID="roundtable-project-context">Business project: {projectName}. Relevant project passages will be included, and saved sessions stay with this project.</Text>}
      <Text style={styles.label}>FORMAT</Text>
      <View style={styles.chips}>
        {ROUNDTABLE_FORMATS.map((f) => (
          <TouchableOpacity key={f.id} onPress={() => { setFormat(f); setRounds(f.defaultRounds); setRoundsText(String(f.defaultRounds)); setRequiredPoints([]); setRoleModels({}); }} testID={`roundtable-format-${f.id}`} accessibilityRole="radio" accessibilityState={{ selected: format.id === f.id }} style={[styles.chip, format.id === f.id && styles.chipOn]}>
            <Text style={format.id === f.id ? styles.chipTextOn : styles.chipText}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.hint} testID="roundtable-blurb">{format.blurb}</Text>
      <Text style={styles.hint}>Roles: {format.roles('').map((r) => r.name).join(', ')}.</Text>
      <Text style={styles.label}>TOPIC</Text>
      <TextInput value={topic} onChangeText={setTopic} multiline placeholder={format.topicHint} placeholderTextColor={colors.textMuted} style={styles.input} testID="roundtable-topic" />
      <Text style={styles.label}>{format.id === 'game' ? 'TURNS YOU PLAY' : 'ROUNDS'}</Text>
      <View style={styles.stepper}>
        <TouchableOpacity onPress={() => setRoundsValue(shown - 1)} accessibilityLabel="One fewer" testID="roundtable-rounds-down" style={styles.stepButton}><Icon name="minus" size={16} color={colors.text} /></TouchableOpacity>
        <Text style={styles.count} testID="roundtable-rounds">{shown}</Text>
        <TouchableOpacity onPress={() => setRoundsValue(shown + 1)} accessibilityLabel="One more" testID="roundtable-rounds-up" style={styles.stepButton}><Icon name="plus" size={16} color={colors.text} /></TouchableOpacity>
        <TextInput value={roundsText} onChangeText={changeRoundsText} onBlur={() => setRoundsText(String(shown))} keyboardType="number-pad" maxLength={2}
          accessibilityLabel={format.id === 'game' ? 'Type the number of turns you play' : 'Type the number of rounds'} testID="roundtable-rounds-input"
          style={[styles.roundsInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
      </View>
      {isDebate && <Text style={styles.hint} testID="roundtable-rounds-hint">Type any number of rounds from 1 to {format.maxRounds}. Round 1 is the opening, later rounds are rebuttals, then closing statements and the judge’s verdict.</Text>}
      {isDebate && <RequiredPointsEditor points={requiredPoints} sides={format.roles('').filter((r) => !r.human && r.id !== 'judge').slice(0, 2).map((r) => ({ id: r.id, name: r.name }))} onChange={setRequiredPoints} />}
      <Text style={styles.label}>NOTES (OPTIONAL)</Text>
      <TextInput value={notes} onChangeText={setNotes} multiline placeholder="Paste facts the roles may use" placeholderTextColor={colors.textMuted} style={[styles.input, styles.notes]} testID="roundtable-notes" />
      {isRoast ? <ResumeRoastIntakePanel value={intake} onChange={setIntake} /> : null}
      {models.length >= 2 && (
        <>
          <Text style={styles.label}>A MODEL FOR EACH ROLE (OPTIONAL)</Text>
          <Text style={styles.hint}>Each role can think on a different downloaded model. Switching models takes a while on a phone, so roles that share a model go together. Your own model is put back at the end.</Text>
          {format.roles('').filter((r) => !r.human).map((r) => (
            <View key={r.id} testID={`roundtable-models-${r.id}`}>
              <Text style={styles.name}>{r.name}</Text>
              <View style={styles.chips}>
                {[{ id: '', name: 'My model' }, ...models].map((m) => (
                  <TouchableOpacity key={m.id || 'mine'} onPress={() => setRoleModels((p) => { const next = { ...p }; if (m.id) next[r.id] = m.id; else delete next[r.id]; return next; })} testID={`roundtable-model-${r.id}-${m.id || 'mine'}`} style={[styles.chip, (roleModels[r.id] ?? '') === m.id && styles.chipOn]}>
                    <Text style={(roleModels[r.id] ?? '') === m.id ? styles.chipTextOn : styles.chipText}>{m.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ))}
        </>
      )}
      <RoundtableOptions
        format={format} answerLength={answerLength} onAnswerLength={setAnswerLength}
        roleThinking={roleThinking}
        onRoleThinking={(roleId: string, effort: RoundtableThinkingEffort) => setRoleThinking((prev) => {
          const next = { ...prev };
          if (effort === 'off') delete next[roleId]; else next[roleId] = effort;
          return next;
        })}
        research={research} onResearch={setResearch}
      />
      {canIllustrate && (
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={styles.name}>Draw the pictures</Text>
            <Text style={styles.hint}>Your image model paints a picture for the scenes, examples and stories in this format. Slower, and it needs the memory an image model uses.</Text>
          </View>
          <Switch value={pictures} onValueChange={setPictures} testID="roundtable-pictures" />
        </View>
      )}
      <Button title="Start" onPress={start} testID="roundtable-start" />
      <RoundtableSavedList
        active={savedSessions} archived={savedArchived} onOpen={onOpen} onRerun={onRerun}
        onArchive={onArchive} onRestore={onRestore} onDelete={onDelete}
      />
    </ScrollView>
  );
};

/** Open a coding chat with the planning room's plan as its first message. */
function startBuilding(session: Session, navigation: { navigate: (...a: any[]) => void }): void {
  const id = startCodingChat();
  if (!id) { Alert.alert('No model', 'Download or pick a text model first.'); return; }
  navigation.navigate('Chat', { conversationId: id, starter: buildStarter(session) });
}

/** Copy a completed Business team roundtable into the project's chats once. */
function keepBusinessChat(done: Session): Session {
  if (done.formatId !== 'business-team' || !done.projectId || done.status !== 'done' || done.savedToChat || !done.turns.some((t) => !t.hidden)) return done;
  const chats = useChatStore.getState();
  const title = `Roundtable: ${formatById(done.formatId)?.label ?? 'Session'} — ${done.topic}`.slice(0, 120);
  const modelId = useAppStore.getState().activeModelId || useAppStore.getState().downloadedModels[0]?.id || '';
  if (!modelId) return done;
  const chatId = chats.createConversation(modelId, title, done.projectId);
  chats.addMessage(chatId, { role: 'user', content: `Business team roundtable\n\nTopic: ${done.topic}\n\nProject notes: ${done.notes || '(none)'}` });
  chats.addMessage(chatId, { role: 'assistant', content: transcriptText(done) });
  return { ...done, savedToChat: true };
}

async function researchBeforeRun(from: Session, live: () => boolean, onPrepared: (session: Session) => void): Promise<Session> {
  const prepared = await prepareRoundtableSession(from);
  if (prepared !== from && live()) onPrepared(prepared);
  return prepared;
}

/** The transcript, whose turn it is, and what the person can do now. */
const RunView: React.FC<{
  session: Session; working: boolean; onRun: (s: Session) => void; onStop: () => void; onSend: (text: string) => void;
  onLeave: () => void; onSaveSummary: () => void; onRerun: () => void; onArchive: () => void; onDelete: () => void; styles: Styles;
}> = ({ session, working, onRun, onStop, onSend, onLeave, onSaveSummary, onRerun, onArchive, onDelete, styles }) => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const wide = useWideLayout(760);
  const roleColors = [colors.primary, colors.success, colors.info, colors.textSecondary];
  const [reply, setReply] = useState('');
  const [listening, setListening] = useState(false);
  const listenRef = useRef(0);
  const scroller = useRef<ScrollView>(null);
  const followRef = useRef<FollowState>(initialFollowState());
  const [followUi, setFollowUi] = useState({ following: true, pendingTurns: 0 });
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => () => { listenRef.current++; void stopSpeech(); }, []);
  const fmt = formatById(session.formatId);
  const turns = session.turns.filter((t) => !t.hidden);
  const requiredStatus = session.requiredPoints?.length ? requiredPointStatus(session.requiredPoints, session.turns) : [];
  const next = session.cursor < session.steps.length ? session.steps[session.cursor] : undefined;
  const speaking = next && next.kind !== 'player' ? session.roles.find((r) => r.id === next.role)?.name : undefined;
  const bar = progress(session);
  const status = session.status === 'done' ? 'finished' : session.status === 'waiting' ? 'your turn' : session.status;

  const applyFollow = (nextState: FollowState) => {
    followRef.current = nextState;
    setFollowUi((prev) => (prev.following === nextState.following && prev.pendingTurns === nextState.pendingTurns ? prev : { following: nextState.following, pendingTurns: nextState.pendingTurns }));
  };
  const scrollEnd = (animated: boolean) => { if (mountedRef.current) scroller.current?.scrollToEnd({ animated }); };
  const onScroll = (event: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    applyFollow(followOnScroll(followRef.current, { offsetY: contentOffset.y, contentHeight: contentSize.height, viewportHeight: layoutMeasurement.height, turnCount: turns.length }));
  };
  const onContentSizeChange = (_width: number, height: number) => {
    const result = followOnContentSize(followRef.current, { contentHeight: height, viewportHeight: followRef.current.viewportHeight, turnCount: turns.length });
    applyFollow(result.state);
    if (result.scrollToEnd) scrollEnd(true);
  };
  const onLayout = (event: { nativeEvent: { layout: { height: number } } }) => {
    const result = followOnLayout(followRef.current, event.nativeEvent.layout.height);
    applyFollow(result.state);
    if (result.scrollToEnd) scrollEnd(false);
  };
  const jump = () => { applyFollow(jumpToLatest(followRef.current, turns.length)); scrollEnd(true); };
  const toggleFollow = () => {
    const current = followRef.current;
    if (current.following) { applyFollow(pauseFollow(current, turns.length)); return; }
    applyFollow(jumpToLatest(current, turns.length));
    scrollEnd(true);
  };

  const listen = async () => {
    if (listening) { listenRef.current++; await stopSpeech(); setListening(false); return; }
    const token = ++listenRef.current;
    setListening(true);
    try {
      const voices = await listVoices('en').catch(() => []);
      const speakers = session.roles.filter((r) => !r.human).length;
      for (const t of turns) {
        if (token !== listenRef.current) break;
        const cast = castLine(hostOf(session, t.role), speakers, voices);
        await speakAndWait(t.text, { voice: cast.voice, pitch: cast.pitch * (speakerIndex(session, t.role) >= 3 ? 1.2 : 1), messageId: 'roundtable' });
      }
    } finally { if (token === listenRef.current) setListening(false); }
  };

  return (
    <View style={styles.runWrap}>
    <ScrollView ref={scroller} contentContainerStyle={[styles.body, wide.column]} onScroll={onScroll} scrollEventThrottle={16}
      onContentSizeChange={onContentSizeChange} onLayout={onLayout} testID="roundtable-run">
      <Text style={styles.name}>{session.topic}</Text>
      {requiredStatus.length > 0 && (
        <View style={styles.requiredBox} testID="roundtable-required-status">
          <Text style={styles.label}>REQUIRED POINTS</Text>
          {requiredStatus.map((item, index) => {
            const sideName = session.roles.find((r) => r.id === item.side)?.name ?? item.side;
            const state = item.said ? 'Said' : session.status === 'done' || session.status === 'error' ? 'Not said' : 'Not yet';
            return <Text key={item.id} style={styles.hint} testID={`roundtable-required-status-${index}`}>{`${state}: ${sideName} must say "${item.text}"`}</Text>;
          })}
        </View>
      )}
      <View style={styles.progressRow}>
        <Text style={styles.hint} testID="roundtable-progress">{bar.done} of {bar.total} steps · {status}</Text>
        <TouchableOpacity onPress={toggleFollow} accessibilityRole="switch" accessibilityState={{ checked: followUi.following }}
          accessibilityLabel="Follow latest turns" testID="roundtable-follow-latest" style={styles.followBtn}>
          <Icon name={followUi.following ? 'check-square' : 'square'} size={15} color={colors.textSecondary} />
          <Text style={styles.followText}>Follow latest</Text>
        </TouchableOpacity>
      </View>
      <RoundtableResearchPanel session={session} />
      {turns.map((t, i) => {
        const role = session.roles.find((r) => r.id === t.role);
        return (
          <View key={`${i}-${t.role}`} style={[styles.turn, role?.human && styles.turnYou]} testID={`roundtable-turn-${i}`}>
            <Text style={[styles.who, { color: roleColors[Math.max(0, session.roles.indexOf(role!)) % 4] }]}>{t.name}</Text>
            {!!t.modelId && <Text style={styles.hint}>{useAppStore.getState().downloadedModels.find(m=>m.id===t.modelId)?.name ?? t.modelId}</Text>}
            {!!t.thinking && t.thinking !== 'off' && <Text style={styles.hint} testID={`roundtable-thinking-status-${i}`}>{t.thinking === 'applied' ? 'Thinking: on for this role.' : 'Thinking: requested but not supported by this role’s model; ran with thinking off.'}</Text>}
            <Text style={styles.text}>{t.text}</Text>
            {!!t.image && <Image source={{ uri: `file://${resolveDocumentPath(t.image)}` }} style={styles.picture} accessibilityLabel={`Picture for ${t.name}'s turn`} testID={`roundtable-picture-${i}`} />}
            {!!t.reviewed && <Text style={styles.hint} testID={`roundtable-review-${i}`}>{t.reviewed === 'approved' ? 'Checked: approved by the reviewer.' : 'Checked: the reviewer asked for changes.'}</Text>}
            {!!t.requiredMissed?.length && <Text style={styles.unmet} testID={`roundtable-required-missed-${i}`}>{`Required point still missing after retries: ${t.requiredMissed.join('; ')}`}</Text>}
          </View>
        );
      })}
      {working && !!speaking && <View style={styles.row}><ActivityIndicator /><Text style={styles.hint} testID="roundtable-speaking">{speaking} is writing...</Text></View>}
      {/* Each turn as it is written, a model load, a picture, and why a step did not work; then a summary once the run stops. */}
      {working ? <LiveProgressPanel runKey={roundtableProgressKey(session.id)} planChatId={null} phaseAlone={false} testID="roundtable-live" /> : <RunSummaryCard runKey={roundtableProgressKey(session.id)} testID="roundtable-summary" />}
      {session.status === 'error' && <Text style={styles.error} testID="roundtable-error">{session.error}</Text>}
      {session.status === 'waiting' && (
        <View testID="roundtable-player">
          <Text style={styles.label}>{(next?.instruction ?? 'Your turn').toUpperCase()}</Text>
          <TextInput value={reply} onChangeText={setReply} multiline placeholder="Type here" placeholderTextColor={colors.textMuted} style={styles.input} testID="roundtable-reply" />
          <Button title="Send" onPress={() => { onSend(reply); setReply(''); }} disabled={!reply.trim() || working} testID="roundtable-send" />
        </View>
      )}
      <RoundtableActions
        session={session} working={working} listening={listening} hasTurns={!!turns.length}
        onRun={onRun} onStop={onStop} onListen={() => { listen(); }} onEpisode={() => navigation.navigate('Study', saveEpisode(session))}
        onLeave={onLeave} onBuild={() => startBuilding(session, navigation)} onSaveSummary={onSaveSummary}
        onRerun={onRerun} onArchive={onArchive} onDelete={onDelete}
        canStartBuilding={canStartBuilding}
        onShare={() => { shareItem({ title: `${fmt?.label}: ${session.topic}`, text: transcriptText(session) }); }}
      />
    </ScrollView>
    {!followUi.following ? (
      <TouchableOpacity onPress={jump} accessibilityRole="button" accessibilityLabel={jumpToLatestLabel(followUi.pendingTurns)}
        testID="roundtable-jump-latest" style={[styles.jumpLatest, { backgroundColor: colors.primary }]}>
        <Icon name="arrow-down" size={16} color={colors.background} />
        <Text style={[styles.jumpText, { color: colors.background }]}>{jumpToLatestLabel(followUi.pendingTurns)}</Text>
      </TouchableOpacity>
    ) : null}
    </View>
  );
};

/** Roles take turns on one model: pick a format, give it a topic, watch it run, and join in where the format asks you to. */
export const RoundtableScreen: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const route=React.useContext(NavigationRouteContext) as {params?:{topic?:string;formatId?:string;notes?:string;projectId?:string}}|undefined;
  const projectId = route?.params?.projectId;
  const project = useProjectStore((s) => projectId ? s.projects.find((p) => p.id === projectId) : undefined);
  const allSavedSessions = useRoundtables((s) => s.sessions);
  const allArchivedSessions = useRoundtables((s) => s.archived ?? []);
  const regularSessions = allSavedSessions.filter((item) => !item.projectId);
  const savedSessions = projectId ? projectRoundtables(project) : regularSessions;
  const savedArchived = projectId ? archivedProjectRoundtables(project) : allArchivedSessions.filter((item) => !item.projectId);
  const [session, setSession] = useState<Session | null>(null);
  const [working, setWorking] = useState(false);
  // Each run has its own stop flag, and only the current run may touch the screen: leaving or starting another one can never
  // be undone by a run that is still finishing its last turn.
  const current = useRef<{ stopped: boolean; left: boolean } | null>(null);
  const halt = () => { if (current.current) current.current.stopped = true; };
  useEffect(() => () => { halt(); keepScreenOn(false, 'roundtable'); }, []);

  const persist = (s: Session) => {
    if (s.projectId) saveProjectRoundtable(s);
    else useRoundtables.getState().save(s);
  };
  const keep = (s: Session) => { setSession(s); persist(s); };
  const saveDecision = (s: Session) => {
    const decision = roundtableDecisionText(s);
    if (!projectId || !decision) return;
    Alert.alert('Save this decision to the project?', `This adds the CEO's summary to Business decisions.md, where other chats in ${project?.name ?? 'this project'} can use it.\n\n${decision.slice(0, 900)}${decision.length > 900 ? '…' : ''}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Save decision', onPress: () => { void saveRoundtableDecision(projectId, s).then(() => Alert.alert('Saved', 'The decision is now available in this project.')).catch((error) => Alert.alert('Could not save', (error as Error).message)); } },
    ]);
  };
  const run = async (from: Session) => {
    if(current.current){ Alert.alert('Roundtable is stopping','Finish the previous model turn before starting another session.'); return; }
    const mine = { stopped: false, left: false };
    current.current = mine;
    const live = () => current.current === mine && !mine.left;
    let local:ReturnType<typeof createLocalRoundtable>;
    try { local=createLocalRoundtable(defaultRoundtableModel(),()=>mine.stopped,{roleThinking:from.roleThinking}); }
    catch(e){ current.current=null; Alert.alert('Roundtable',(e as Error).message); return; }
    setWorking(true);
    setSession(from);
    keepScreenOn(true, 'roundtable'); // several model turns in a row: don't let the phone sleep and pause it
    try {
      const prepared = await researchBeforeRun(from, live, setSession);
      persist(prepared);
      let done = await advance(prepared, { ask: local.ask, shouldStop: () => mine.stopped, onUpdate: (s) => { persist(s); if (live()) setSession(s); }, useModel: local.useModel, modelUsed: local.modelUsed, thinkingUsed: local.thinkingUsed, illustrate: (turn, sess) => illustrateScene(turn, sess, local.ask) });
      done = keepBusinessChat(done);
      if (live()) keep(done); else persist(done); // a run that was left still keeps what it wrote, without touching the screen
    } catch (error) {
      const failed = { ...from, status: 'error' as const, error: (error as Error).message };
      if (live()) { setSession(failed); Alert.alert('Roundtable stopped', failed.error); }
      try { persist(failed); } catch { /* The project may have locked while a turn was running. */ }
    } finally {
      try { await local.restore(); } catch(e) { if(live())Alert.alert('Roundtable model restoration',(e as Error).message); }
      if (current.current===mine) { current.current=null; setWorking(false); keepScreenOn(false, 'roundtable'); }
    }
  };
  const leave = () => {
    if(current.current){ current.current.stopped=true; current.current.left=true; }
    setWorking(false); keepScreenOn(false, 'roundtable'); setSession(null);
  };

  const start = (initial: Session) => {
    void (async () => {
      try {
        const withContext = projectId ? await addProjectContext(initial, projectId) : initial;
        await run(withContext);
      } catch (error) {
        Alert.alert('Roundtable', (error as Error).message);
      }
    })();
  };
  const { archiveSaved, restoreSaved, deleteSaved, confirmDeleteCurrent, rerunSaved } = useRoundtableLibrary({
    projectId, session, leave, run: (next) => run(next),
  });

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <ScreenHeader title={session ? formatById(session.formatId)?.label ?? 'Roundtable' : 'Roundtable'} onBack={session ? leave : undefined} />
      {session
        ? <RunView session={session} working={working} styles={styles} onRun={(s) => { void run(s); }} onStop={halt} onLeave={leave} onSaveSummary={() => saveDecision(session)}
          onRerun={() => rerunSaved(session)} onArchive={() => archiveSaved(session.id)} onDelete={() => confirmDeleteCurrent(session)}
          onSend={(text) => { const next = playerSays(session, text); keep(next); void run(next); }} />
        : <SetupView styles={styles} savedSessions={savedSessions} savedArchived={savedArchived} projectName={project?.kind === 'business' ? project.name : undefined}
          initialTopic={route?.params?.topic} initialFormat={route?.params?.formatId} initialNotes={route?.params?.notes}
          onStart={start} onOpen={setSession} onArchive={archiveSaved} onRestore={restoreSaved} onDelete={deleteSaved} onRerun={rerunSaved} />}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, _shadows: ThemeShadows) => ({
  fill: { flex: 1, backgroundColor: colors.background },
  runWrap: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.sm },
  progressRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: SPACING.sm },
  followBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.xs },
  followText: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  jumpLatest: { position: 'absolute' as const, right: SPACING.lg, bottom: SPACING.lg, flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.xs, minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, borderRadius: 24, zIndex: 10 },
  jumpText: { ...TYPOGRAPHY.bodySmall },
  hint: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary, marginTop: SPACING.md },
  name: { ...TYPOGRAPHY.h2, color: colors.text },
  count: { ...TYPOGRAPHY.h2, color: colors.text, minWidth: 32, textAlign: 'center' as const },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: SPACING.xs },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...TYPOGRAPHY.bodySmall, color: colors.text },
  chipTextOn: { ...TYPOGRAPHY.bodySmall, color: colors.background },
  input: { ...TYPOGRAPHY.body, color: colors.text, backgroundColor: colors.surface, borderRadius: 8, padding: SPACING.sm, minHeight: 56, textAlignVertical: 'top' as const },
  notes: { minHeight: 80 },
  stepper: { flexDirection: 'row' as const, alignItems: 'center' as const, flexWrap: 'wrap' as const, gap: SPACING.sm },
  stepButton: { width: SIZES.touchTarget, height: SIZES.touchTarget, borderRadius: SIZES.touchTarget / 2, borderWidth: 1, borderColor: colors.border, alignItems: 'center' as const, justifyContent: 'center' as const },
  roundsInput: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: 8, minWidth: 64, minHeight: SIZES.touchTarget, textAlign: 'center' as const, paddingHorizontal: SPACING.sm },
  requiredBox: { gap: SPACING.xs, padding: SPACING.sm, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  unmet: { ...TYPOGRAPHY.meta, color: colors.error },
  saved: { padding: SPACING.sm, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  turn: { padding: SPACING.sm, borderRadius: 8, backgroundColor: colors.surface, gap: 2 },
  turnYou: { borderWidth: 1, borderColor: colors.primary },
  who: { ...TYPOGRAPHY.label },
  text: { ...TYPOGRAPHY.body, color: colors.text },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  grow: { flex: 1 },
  picture: { width: '100%' as const, aspectRatio: 1, borderRadius: 8, marginTop: SPACING.xs },
  error: { ...TYPOGRAPHY.bodySmall, color: colors.error },
  actions: { gap: SPACING.sm, marginTop: SPACING.md },
});
