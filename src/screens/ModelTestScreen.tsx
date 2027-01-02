import { logIgnored } from '../utils/logIgnored';
import { SPACING, TYPOGRAPHY , FONT_SIZE } from '../constants';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, ActivityIndicator, ScrollView, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useWideLayout } from '../hooks/useWideLayout';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useAppStore } from '../stores';
import { activeModelService } from '../services/activeModelService';
import { llmService } from '../services/llm';
import { describeOffload } from '../services/gpuOffload';
import { liteRTService } from '../services/litert';
import { hardwareService } from '../services/hardware';
import type { Message } from '../types';
import { useSpeedStats, estimateReply, fmtSec, speedHealthLabel } from '../atlasTools/speed';
import { localUniqueId } from '../utils/uniqueId';
import { ImageModelTestScreen } from './ImageModelTestScreen';
import { ModelGradesCard } from '../components/ModelGradesCard';
import { exams } from '../learning/engine';
import { isOverridableMemoryError } from '../utils/modelLoadErrors';
import { currentTarget } from '../platform/featureSupport';
import { isHtpEligibleFileName } from '../utils/acceleration';
import { cancelTuning, tuneDevice, type TuneOutcome, type TuneProgress } from '../services/deviceTuner';
import { useLocalProfiles } from '../services/performance/localProfileStore';
import { profileKey, type LocalProfile } from '../services/performance/localProfile';
import { getBuildStamp } from '../utils/buildStamp';
import { EmptyState } from '../components/EmptyState';
import { HUE, ON_COLOR } from '../design/hues';
import { ConnectButton } from '../connect/ConnectButton';
const COLOR_FFF = ON_COLOR;
const BORDERCOLOR_D4A017 = HUE.gold;
const uiStyles = StyleSheet.create({
  deepRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginVertical: SPACING.sm, minHeight: 48 },
  deepText: { flex: 1, ...TYPOGRAPHY.bodySmall },
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md },
  backButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { ...TYPOGRAPHY.h2, marginLeft: 8, flex: 1 },
  content: { padding: SPACING.md, paddingBottom: 60, width: '100%', maxWidth: 900, alignSelf: 'center' },
  name: { fontWeight: '400', fontSize: FONT_SIZE.subtitle },
  meta: { fontSize: FONT_SIZE.small, marginTop: 2 },
  sectionTop: { marginTop: SPACING.sm },
  blockTop: { marginTop: SPACING.md },
  primaryButton: { borderRadius: 10, minHeight: 48, paddingVertical: SPACING.md, alignItems: 'center', justifyContent: 'center' },
  primaryButtonText: { color: COLOR_FFF, fontWeight: '400' },
  outlineButton: { marginTop: 10, borderWidth: 1 },
  buttonInner: { borderRadius: 10, minHeight: 48, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontWeight: '400' },
  sectionNote: { marginTop: SPACING.xs },
  actionButton: { marginTop: 10, minHeight: 48, justifyContent: 'center' },
  actionButtonShape: { borderRadius: 10, minHeight: 48, padding: 11, justifyContent: 'center' },
  inlineAction: { minHeight: 48, justifyContent: 'center' },
  optionItem: { marginTop: 6 },
  resultText: { fontWeight: '400', marginTop: SPACING.sm },
  row: { flexDirection: 'row' },
  spinner: { width: 20 },
  rowBody: { flex: 1, marginLeft: SPACING.md },
  rowTitle: { fontWeight: '400' },
  rowDetail: { marginTop: 3 },
  cardBorder: { borderWidth: 1 },
});

const WHITE = ON_COLOR;
const buttonText = { fontWeight: '400' as const, textAlign: 'center' as const };

type Status = 'wait' | 'run' | 'ok' | 'warn' | 'fail' | 'skip';
interface Step { key: string; title: string; status: Status; detail: string }

const STEPS: Array<Pick<Step, 'key' | 'title'>> = [
  { key: 'fit', title: 'Fits in memory' },
  { key: 'load', title: 'Loads' },
  { key: 'speed', title: 'Writing speed' },
  { key: 'read', title: 'Reading speed (long documents)' },
  { key: 'ctx', title: 'Memory size (context)' },
  { key: 'accel', title: currentTarget() === 'windows' ? 'CPU / GPU' : 'GPU / NPU' },
  { key: 'extras', title: 'Abilities' },
];

const LONG_TEXT = Array.from({ length: 40 }, (_, i) =>
  `Section ${i + 1}. A traveller walked along the river, counting stones and noting the weather, the birds and the colour of the water before the evening rain.`,
).join(' ');

const msg = (content: string, role: Message['role'] = 'user'): Message => ({ id: localUniqueId('test'), role, content, timestamp: Date.now() });

const tps0 = (v: { text: string }) => /slow/i.test(v.text);
const speedWords = (tps: number) => {
  const health = speedHealthLabel(tps);
  if (health === 'slow') return 'slow - you will wait for each answer';
  if (health === 'usable') return 'about reading speed - fine for chatting';
  if (health === 'good') return 'good - faster than you can read';
  return health;
};

/** Runs a model through a quick check: will it fit, does it load, how fast it writes and reads, what it can do. */
const TextModelTestScreen: React.FC = () => {
  const wide = useWideLayout(1000);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const modelId: string = route.params?.modelId;
  const model = useAppStore((s) => s.downloadedModels.find((m) => m.id === modelId));
  const [steps, setSteps] = useState<Step[]>(STEPS.map((s) => ({ ...s, status: 'wait', detail: '' })));
  const [running, setRunning] = useState(false);
  const [verdict, setVerdict] = useState<{ good: boolean; text: string } | null>(null);
  const [prevId, setPrevId] = useState<string | null>(null);
  const [faster, setFaster] = useState<string | null>(null);
  // Memory refusal can be overridden, the same "Load Anyway" the chat offers.
  const [canForce, setCanForce] = useState(false);
  const [tuneBusy, setTuneBusy] = useState(false);
  const [deepTune, setDeepTune] = useState(false);
  const [tune, setTune] = useState<TuneProgress | null>(null);
  const [tuned, setTuned] = useState<TuneOutcome | null>(null);
  const [localProfile, setLocalProfile] = useState<LocalProfile | null>(null);
  const [localProfileKey, setLocalProfileKey] = useState('');
  const [tuneError, setTuneError] = useState<string | null>(null);
  const cancelled = useRef(false);
  const runningRef = useRef(false);
  const previousModelId = useRef<string | null>(null);
  const testRun = useRef<Promise<void> | null>(null);
  const testPhase = useRef<'idle' | 'checking' | 'loading' | 'generating'>('idle');
  useEffect(() => () => {
    if (!runningRef.current) return;
    cancelled.current = true;
    void (async () => {
      // Loading cannot be cancelled safely at the native boundary, so let it settle.
      // During generation, stop only the engine used by this test before awaiting it.
      if (testPhase.current === 'generating') {
        if (model?.engine === 'litert') await liteRTService.stopGeneration();
        else await llmService.stopGeneration();
      }
      await testRun.current?.catch(() => undefined);
      // A different model may have been selected by the time the screen closes. Only
      // release this test's model when it is still the active selection.
      if (useAppStore.getState().activeModelId !== modelId) return;
      await activeModelService.unloadTextModel(false);
      if (previousModelId.current) activeModelService.selectTextModel(previousModelId.current);
    })().catch((error) => logIgnored('stopping model test on screen close')(error));
  }, [model, modelId]);

  const set = (key: string, status: Status, detail: string) =>
    setSteps((all) => all.map((s) => (s.key === key ? { ...s, status, detail } : s)));

  const run = async (force = false) => {
    if (!model || running) return;
    cancelled.current = false;
    runningRef.current = true;
    testPhase.current = 'checking';
    setRunning(true);
    setCanForce(false);
    setVerdict(null);
    setFaster(null);
    setSteps(STEPS.map((s) => ({ ...s, status: 'wait', detail: '' })));
    const store = useAppStore.getState();
    const before = store.activeModelId;
    const restoreModelId = previousModelId.current ?? (before && before !== model.id ? before : null);
    previousModelId.current = restoreModelId;
    setPrevId(restoreModelId);
    const isLite = model.engine === 'litert';
    let ok = true;
    let tps = 0;
    try {
      if (llmService.isCurrentlyGenerating()) {
        throw new Error('A chat answer is still being written. Wait for it to finish, then test again.');
      }
      // 1. Memory
      set('fit', 'run', 'Checking…');
      const mem = await activeModelService.checkMemoryForModel(model.id, 'text');
      const total = hardwareService.getTotalMemoryGB();
      const need = `needs about ${mem.requiredMemoryGB.toFixed(1)} GB; ${mem.availableMemoryGB.toFixed(1)} GB usable of ${total.toFixed(0)} GB`;
      if (!mem.canLoad && !force) { set('fit', 'fail', `Too big for this device (${need}). Try a smaller or more compressed version (Q4), or tap Load anyway.`); ok = false; setCanForce(true); throw new Error(''); }
      if (!mem.canLoad) set('fit', 'warn', `Forced (${need}). The app or other apps may be closed.`);
      else set('fit', mem.severity === 'warning' ? 'warn' : 'ok', mem.severity === 'warning' ? `Tight (${need}). Other apps may get closed.` : `Yes (${need})`);
      if (cancelled.current) return;

      // 2. Load
      testPhase.current = 'loading';
      set('load', 'run', before === model.id ? 'Already loaded' : 'Loading… (can take a minute)');
      const t0 = Date.now();
      await activeModelService.loadTextModel(model.id, undefined, force ? { override: true } : undefined);
      testPhase.current = 'generating';
      const loadS = (Date.now() - t0) / 1000;
      set('load', 'ok', before === model.id && loadS < 1 ? 'Already loaded' : `Loaded in ${loadS.toFixed(1)} s`);
      if (cancelled.current) return;

      // 3. Writing speed
      set('speed', 'run', 'Writing a short paragraph…');
      const keptOutLen = useSpeedStats.getState().byModel[model.id]?.outLen || 0; // the test paragraph isn't a typical answer
      let sample = '';
      if (isLite) {
        liteRTService.invalidateConversation();
        sample = await liteRTService.generateRaw('Write one short paragraph (about 60 words) about rivers. No title.');
        const st = liteRTService.getLastBenchmarkStats();
        tps = st?.decodeTokensPerSecond || 0;
      } else {
        sample = await llmService.generateResponse([msg('Write one short paragraph (about 60 words) about rivers. No title.')], { disableThinking: true });
        const st = llmService.getPerformanceStats();
        tps = st.lastDecodeTokensPerSecond || st.lastTokensPerSecond || 0;
      }
      if (keptOutLen) useSpeedStats.setState((st) => st.byModel[model.id] ? { byModel: { ...st.byModel, [model.id]: { ...st.byModel[model.id], outLen: keptOutLen } } } : st);
      if (!sample.trim()) { set('speed', 'fail', 'The model loaded but wrote nothing. The file may be damaged or not a chat model.'); ok = false; }
      else set('speed', tps < 3 ? 'warn' : 'ok', `${tps.toFixed(1)} word-pieces per second: ${speedWords(tps)}.\nSample: "${sample.trim().slice(0, 160)}${sample.length > 160 ? '...' : ''}"`);
      if (cancelled.current) return;

      // 4. Reading speed (prompt processing)
      set('read', 'run', 'Reading a long passage…');
      try {
        let readTps = 0;
        if (isLite) {
          liteRTService.invalidateConversation();
          await liteRTService.generateRaw(`${LONG_TEXT}\n\nIn one word, what was the traveller counting?`);
          const st = liteRTService.getLastBenchmarkStats();
          readTps = st?.prefillTokensPerSecond || 0;
        } else {
          await llmService.generateWithMaxTokens([msg(`${LONG_TEXT}\n\nIn one word, what was the traveller counting?`)], 4);
          // Native prefill timing is recorded by llama.rn; elapsed wall time also
          // includes generation and must never be presented as prompt tok/s.
          // The experimental Vulkan engine does not yet export native prefill timings.
          // Never show a previous llama.rn value as this Vulkan run's throughput.
          readTps = llmService.getGpuInfo().gpuBackend === 'Vulkan' ? 0 : (useSpeedStats.getState().byModel[model.id]?.prefill || 0);
        }
        const pageSec = readTps > 0 ? 500 / readTps : 0; // ~500 tokens per page
        set('read', readTps > 0 && readTps < 40 ? 'warn' : 'ok', readTps > 0
          ? `About ${Math.round(readTps)} pieces per second - roughly ${pageSec < 1 ? 'under a second' : String(pageSec.toFixed(0)).concat(' s')} per page of a document.`
          : 'Done (speed not reported by this engine).');
      } catch (e: any) { set('read', 'warn', `Could not measure: ${e?.message || e}`); }
      if (cancelled.current) return;

      // 5. Context
      const maxCtx = useAppStore.getState().modelMaxContext;
      const usedCtx = isLite ? liteRTService.getContextUsage().max : llmService.getPerformanceSettings().contextLength;
      const kWords = (n: number) => `${(n / 1024).toFixed(0)}K (about ${Math.round((n * 0.75) / 1000)} thousand words)`;
      set('ctx', 'ok', `Running with ${usedCtx ? kWords(usedCtx) : 'unknown'}${!isLite && maxCtx ? '; the model can go up to '.concat(String(kWords(maxCtx))) : ''}. Change it in Chat settings > Memory size. Bigger uses more RAM and gets slower.`);

      // 6. Acceleration
      if (isLite) {
        const be = liteRTService.getActiveBackend();
        set('accel', be === 'cpu' ? 'warn' : 'ok', be === 'npu' ? 'Running on the NPU' : be === 'gpu' ? 'Running on the GPU' : 'Running on the CPU only');
      } else {
        const g = llmService.getGpuInfo();
        let qualcomm = false;
        try { qualcomm = (await hardwareService.getSoCInfo()).vendor === 'qualcomm'; } catch (skippedError) { /* unknown */ logIgnored('ModelTestScreen.tsx line 203')(skippedError); }
        if (qualcomm && /q4_k/i.test(model.fileName || '') && !g.gpu) setFaster('Q4_K GPU acceleration depends on your installed OpenCL runtime; try a Q4_0 build if GPU loading fails.');
        // The NPU runs the quants llama.cpp's Hexagon backend repacks: point to one of those.
        let hasNpu = false;
        try { hasNpu = (await hardwareService.getAccelerationCapability()).hasNpu; } catch (skippedError) { /* unknown */ logIgnored('ModelTestScreen.tsx line 207')(skippedError); }
        const npuFormat = isHtpEligibleFileName(model.fileName || '');
        const fileQuant = (model.fileName || '').match(/(?:^|[-_.])(i?q\d[\w]*?|f16|bf16)(?=\.gguf$|$)/i)?.[1]?.toUpperCase();
        if (hasNpu && !npuFormat && !llmService.supportsVision()) setFaster(`This device has an NPU, but this file's format${fileQuant ? ' ('.concat(String(fileQuant), ')') : ''} cannot use it. Download an NPU-compatible build of the same model (for example Q4_0 or Q4_K_M) to run it on the NPU, usually much faster.`);
        const quant = /q4_k/i.test(model.fileName || '') ? ' Q4_K GPU performance depends on native backend support.' : '';
        const note = llmService.getBackendFallbackNotice();
        if (llmService.isCpuForFileType()) set('accel', 'warn', 'CPU fallback: this model quantization is not eligible for the selected accelerator. OpenCL and Hexagon support different formats.');
        else set('accel', g.gpu ? 'ok' : 'warn', g.gpu ? `GPU (${g.gpuBackend || 'on'}), ${describeOffload(g.gpuLayers, g.totalLayers ?? -1)} on the accelerator.${g.reasonNoGPU ? ' '.concat(String(g.reasonNoGPU), '.') : ''}${quant}` : `CPU only.${note ? ' '.concat(String(note)) : ' Turn on the GPU in Settings > Text generation.'}${quant}`);
      }

      // 7. Abilities
      const abil: string[] = [];
      if (isLite) { abil.push((model as any).liteRTVision ? 'sees pictures' : 'text only'); }
      else {
        abil.push(llmService.supportsVision() ? 'sees pictures' : 'text only');
        abil.push(llmService.supportsToolCalling() ? 'can use tools (search, files, notes)' : 'no tool use');
        abil.push(llmService.supportsThinking() ? 'can think step by step' : 'no thinking mode');
      }
      set('extras', 'ok', abil.join(' · '));

      const q = estimateReply(model.id, 40);
      const doc = estimateReply(model.id, 3000);
      const timing = q ? `\n\nA normal answer takes about ${fmtSec(q.totalSec)} (first words after ${fmtSec(q.firstWordsSec)}).${doc ? ' With a 6-page document attached, first words come after about '.concat(String(fmtSec(doc.firstWordsSec)), '.') : ''} Thinking makes answers take 2-4 times longer.` : '';
      setVerdict(ok
        ? { good: tps >= 3, text: (tps >= 3 ? 'This model works well on this device.' : 'This model works, but answers will be slow. A smaller model will feel much faster.') + timing }
        : { good: false, text: 'This model had a problem. See the red line above.' });
    } catch (e: any) {
      const m = e?.message || String(e || '');
      if (!force && isOverridableMemoryError(e)) setCanForce(true);
      setSteps((all) => {
        const cur = all.find((s) => s.status === 'run');
        return cur ? all.map((s) => (s === cur ? { ...s, status: 'fail', detail: m || 'Failed' } : s)) : all;
      });
      setVerdict({ good: false, text: m ? `Did not pass: ${m}` : 'Did not pass. See above.' });
    } finally {
      testPhase.current = 'idle';
      runningRef.current = false;
      setRunning(false);
    }
  };

  const startTest = (force = false) => {
    if (!model || runningRef.current) return;
    const task = run(force);
    testRun.current = task;
    void task.finally(() => { if (testRun.current === task) testRun.current = null; });
  };

  const goBackToPrev = async () => {
    if (!prevId) return;
    try { await activeModelService.unloadTextModel(false); } catch (skippedError) { /* ignore */ logIgnored('ModelTestScreen.tsx line 248')(skippedError); }
    useAppStore.getState().setActiveModelId(prevId);
    setPrevId(null);
  };

  const findBest = async () => {
    if (!model || tuneBusy || running) return;
    setTuneBusy(true); setTuned(null); setLocalProfile(null); setLocalProfileKey(''); setTuneError(null); setTune(null);
    try {
      const outcome = await tuneDevice(model.id, setTune, { deep: deepTune });
      setTuned(outcome);
      if (outcome.best && !outcome.cancelled) {
        let deviceId = 'this-device';
        try { deviceId = (await hardwareService.getDeviceInfo()).deviceModel || deviceId; } catch { /* keep the generic device name */ }
        const engineVersion = `${model.engine ?? 'llama'}:${getBuildStamp().version ?? 'unknown'}`;
        const key = profileKey(deviceId, model.id, engineVersion);
        const trials = outcome.results
          .filter((r) => !r.error && r.tps > 0)
          .map((r) => ({ configId: r.option.id, tokensPerSec: r.tps, samples: [r.tps] }));
        const saved = useLocalProfiles.getState().recordTuning({ deviceId, modelId: model.id, engineVersion, trials, now: Date.now() });
        setLocalProfile(saved);
        setLocalProfileKey(saved ? key : '');
      }
    }
    catch (e: any) { setTuneError(e?.message || String(e)); }
    finally { setTuneBusy(false); setTune(null); }
  };

  const icon = (s: Status) => ({ wait: ['circle', colors.textMuted], run: ['loader', colors.primary], ok: ['check-circle', colors.success ?? HUE.moss], warn: ['alert-triangle', HUE.gold], fail: ['x-circle', colors.error], skip: ['minus-circle', colors.textMuted] } as Record<Status, [string, string]>)[s];
  const card = { backgroundColor: colors.surface, borderRadius: 12, padding: 14, marginBottom: 10 };
  const prevName = useAppStore((s) => s.downloadedModels.find((m) => m.id === prevId)?.name);

  return (
    <SafeAreaView style={[uiStyles.screen, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={uiStyles.header}>
        <TouchableOpacity accessibilityLabel="Go back" accessibilityRole="button" onPress={() => navigation.goBack()} style={uiStyles.backButton}><Icon name="arrow-left" size={22} color={colors.text} /></TouchableOpacity>
        <Text style={[{ color: colors.text }, uiStyles.title]} accessibilityRole="header">Test model</Text>
        <ConnectButton />
      </View>
      <ScrollView contentContainerStyle={[uiStyles.content, wide.column]}>
        {!model ? <EmptyState icon="cpu" title="This model is not on this device" body="It may have been deleted. Open My models to test another one." action={{ label: 'Go back', onPress: () => navigation.goBack() }} testID="model-test-missing" /> : (
          <>
            <View style={card}>
              <Text style={[{ color: colors.text }, uiStyles.name]}>{model.name}</Text>
              <Text style={[{ color: colors.textMuted }, uiStyles.meta]}>{model.fileName} · {hardwareService.formatModelSize(model)}</Text>
              <Text style={[{ color: colors.textSecondary }, uiStyles.sectionTop]}>Checks whether this model fits, loads, how fast it writes and reads, and what it can do. Takes about a minute. The model stays loaded afterwards.</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={running ? 'Test running' : verdict ? 'Test again' : 'Start test'} accessibilityState={{ disabled: running, busy: running }} onPress={() => startTest()} disabled={running} style={[uiStyles.blockTop, { backgroundColor: running ? colors.border : colors.primary }, uiStyles.primaryButton]}>
                {running ? <ActivityIndicator color={ON_COLOR} /> : <Text style={uiStyles.primaryButtonText}>{verdict ? 'Test again' : 'Start test'}</Text>}
              </TouchableOpacity>
              {canForce && !running && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Load anyway, may close other apps" testID="model-test-load-anyway" onPress={() => startTest(true)} style={[uiStyles.outlineButton, { borderColor: colors.error }, uiStyles.buttonInner]}>
                  <Text style={{ color: colors.error }}>Load anyway</Text>
                  <Text style={[{ color: colors.textMuted }, uiStyles.meta]}>May close other apps or crash if memory runs out</Text>
                </TouchableOpacity>
              )}
            </View>
            <ModelGradesCard modelId={model.id} history={exams.history(200)} />
            {model.engine === 'llama' && (
              <View style={card} testID="model-tune">
                <Text style={[{ color: colors.text }, uiStyles.sectionTitle]}>Find the best settings</Text>
                <Text style={[{ color: colors.textSecondary }, uiStyles.sectionNote]}>{currentTarget() === 'windows' ? 'Loads this model with the available GPU and CPU settings, times a short reply each way and keeps the fastest. Takes a few minutes. Your chat is not touched.' : 'Loads this model a few ways (automatic GPU or NPU, and the CPU with different thread counts), times a short reply each way and keeps the fastest. Takes a few minutes. Your chat is not touched.'}</Text>
                <View style={uiStyles.deepRow}>
                  <Text style={[{ color: colors.textSecondary }, uiStyles.deepText]}>Also time batch sizes with a long prompt (a few minutes longer; speeds up reading what you send)</Text>
                  <Switch value={deepTune} onValueChange={setDeepTune} disabled={tuneBusy} testID="model-tune-deep"
                    accessibilityLabel="Also time batch sizes with a long prompt"
                    trackColor={{ false: colors.border, true: `${colors.primary}80` }} thumbColor={deepTune ? colors.primary : colors.textMuted} />
                </View>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={tuneBusy ? 'Trying settings' : 'Try settings to find the best'} accessibilityState={{ disabled: running || tuneBusy }} onPress={findBest} disabled={running || tuneBusy} testID="model-tune-start" style={[uiStyles.actionButton, { backgroundColor: tuneBusy ? colors.border : colors.primary }, uiStyles.actionButtonShape]}>
                  <Text style={[buttonText, { color: WHITE }]}>{tuneBusy ? `Trying ${tune?.step ?? 1} of ${tune?.steps ?? '...'}: ${tune?.label ?? ''}` : tuned ? 'Find again' : 'Find the best settings'}</Text>
                </TouchableOpacity>
                {tuneBusy && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Stop and keep my settings" onPress={cancelTuning} style={[uiStyles.sectionTop, uiStyles.inlineAction]} testID="model-tune-cancel"><Text style={{ color: colors.error }}>Stop and keep my settings</Text></TouchableOpacity>
                )}
                {!!tuneError && <Text style={[{ color: colors.error }, uiStyles.sectionTop]}>{tuneError}</Text>}
                {tuned?.results.map((r) => (
                  <Text key={r.option.id} style={[{ color: colors.textSecondary }, uiStyles.optionItem]}>
                    {r.option.label}: {r.error ? `failed (${r.error})` : `${r.tps.toFixed(1)} tok/s, first words after ${r.firstWordSec.toFixed(1)} s`}
                  </Text>
                ))}
                {!!tuned && (
                  <Text style={[{ color: colors.text }, uiStyles.resultText]} testID="model-tune-result">
                    {tuned.best ? `Using ${tuned.best.option.label} (${tuned.best.tps.toFixed(1)} tok/s). Change it any time in Settings, Text generation.` : tuned.cancelled ? 'Stopped. Your settings are unchanged.' : 'None of the options worked, so your settings are unchanged.'}
                  </Text>
                )}
                {!!localProfile && (
                  <View style={uiStyles.sectionTop} testID="model-local-profile">
                    <Text style={[{ color: colors.textSecondary }, uiStyles.optionItem]}>
                      Saved local profile: {localProfile.configId} · typical {localProfile.median.toFixed(1)} tok/s · slowest {localProfile.worst.toFixed(1)} tok/s{localProfile.overridden ? ' (your choice)' : ''}.
                    </Text>
                    {tuned?.results.filter((r) => !r.error && r.tps > 0 && r.option.id !== localProfile.configId).map((r) => (
                      <TouchableOpacity key={r.option.id} testID={`model-local-profile-prefer-${r.option.id}`} accessibilityRole="button"
                        accessibilityLabel={`Prefer ${r.option.label} next time`}
                        style={uiStyles.inlineAction}
                        onPress={() => { const next = useLocalProfiles.getState().setOverride(localProfileKey, r.option.id); if (next) setLocalProfile(next); }}>
                        <Text style={{ color: colors.primary }}>Prefer {r.option.label} next time</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            )}
            {steps.map((s) => {
              const [name, color] = icon(s.status);
              return (
                <View key={s.key} style={[card, uiStyles.row]}>
                  {s.status === 'run' ? <ActivityIndicator size="small" color={colors.primary} style={uiStyles.spinner} /> : <Icon name={name} size={20} color={color} />}
                  <View style={uiStyles.rowBody}>
                    <Text style={[{ color: colors.text }, uiStyles.rowTitle]}>{s.title}</Text>
                    {!!s.detail && <Text style={[{ color: colors.textSecondary }, uiStyles.rowDetail]}>{s.detail}</Text>}
                  </View>
                </View>
              );
            })}
            {!!verdict && (
              <View style={[card, [uiStyles.cardBorder, { borderColor: verdict.good ? colors.success ?? HUE.moss : BORDERCOLOR_D4A017 }]]}>
                <Text style={[{ color: colors.text }, uiStyles.sectionTitle]}>{verdict.text}</Text>
                {!!faster && !running && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={faster} onPress={() => navigation.navigate('Main', { screen: 'ModelsTab', params: { initialTab: 'text', initialSearchQuery: `${model.name.replace(/[-_. ]?(i?q\d[\w]*|f16|bf16|gguf)$/gi, '').trim()}` } })} style={uiStyles.actionButton} testID="model-test-find-faster">
                    <Text style={{ color: colors.primary }}>{faster} {/NPU/.test(faster) ? 'Get the NPU version' : 'Find it'}</Text>
                  </TouchableOpacity>
                )}
                {!!verdict && !verdict.good && tps0(verdict) && !running && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Browse smaller models" onPress={() => navigation.navigate('Main', { screen: 'ModelsTab', params: { initialTab: 'text' } })} style={uiStyles.actionButton}>
                    <Text style={{ color: colors.primary }}>Browse smaller models</Text>
                  </TouchableOpacity>
                )}
                {!!prevId && !running && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Switch back to ${prevName || 'the previous model'}`} onPress={goBackToPrev} style={uiStyles.actionButton}>
                    <Text style={{ color: colors.primary }}>Switch back to {prevName || 'the previous model'}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/** Keep the existing navigation route, but route image models to a real image test. */
export const ModelTestScreen: React.FC = () => {
  const route = useRoute<any>();
  const id: string | undefined = route.params?.modelId;
  const imageMatch = useAppStore(s => s.downloadedImageModels.some(m => m.id === id));
  return route.params?.modelType === 'image' || (imageMatch && route.params?.modelType !== 'text')
    ? <ImageModelTestScreen /> : <TextModelTestScreen />;
};
