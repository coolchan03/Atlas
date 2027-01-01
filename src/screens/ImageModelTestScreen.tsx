import { logIgnored } from '../utils/logIgnored';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, ActivityIndicator, Image, ScrollView, Share, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import RNFS from 'react-native-fs';
import { useTheme } from '../theme';
import { useAppStore } from '../stores';
import { activeModelService } from '../services/activeModelService';
import { imageGenerationService } from '../services/imageGenerationService';
import { localDreamGeneratorService, type NativeImageRuntimeStatus } from '../services/localDreamGenerator';
import { describeGpuProbe, describeGpuProbeError } from '../services/imageGpuProbe';
import { hardwareService } from '../services/hardware';
import { selectImageAccelerator, imageComputeMode } from '../services/imageAcceleratorSelection';
import type { GeneratedImage, ONNXImageModel } from '../types';
import { imageTestPreset, type ImageTestMode } from '../utils/nativeImageTuning';
import { isOverridableMemoryError } from '../utils/modelLoadErrors';
import { getMissingImageSupportGuides, isRunnableNativeModel, imageFamilyDisplay } from '../utils/nativeImageCompatibility';
import { HUE, ON_COLOR } from '../design/hues';
import { ErrorState } from '../components/ErrorState';
import { SPACING, FONT_SIZE, TYPOGRAPHY } from '../constants';
import { SIZES } from '../design/tokens';

const COLOR_FFF = ON_COLOR;
const COLOR_B78A26 = HUE.brass;
const uiStyles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md },
  backButton: { minWidth: SIZES.touchTarget, minHeight: SIZES.touchTarget, alignItems: 'center' as const, justifyContent: 'center' as const },
  headerTitle: { ...TYPOGRAPHY.h2, marginLeft: SPACING.sm },
  content: { padding: SPACING.md, paddingBottom: 56, maxWidth: 850, width: '100%', alignSelf: 'center' },
  modelName: { fontSize: FONT_SIZE.subtitle, fontWeight: '400' },
  testNote: { marginTop: 6 },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: SPACING.md },
  spaceTop: { marginTop: SPACING.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: SPACING.sm },
  switchRowTight: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  smallText: { fontSize: FONT_SIZE.small },
  centeredTop: { marginTop: SPACING.md, alignItems: 'center' },
  buttonLabel: { fontWeight: '400' },
  probeResult: { marginTop: 9 },
  shareButton: { minHeight: SIZES.touchTarget, justifyContent: 'center' as const },
  centered: { alignItems: 'center' },
  primaryButton: { minHeight: SIZES.touchTarget, justifyContent: 'center' as const, padding: SPACING.md, borderRadius: 10, marginTop: SPACING.md },
  primaryButtonText: { color: COLOR_FFF, fontWeight: '400' },
  loadAnywayButton: { marginTop: 10, borderWidth: 1 },
  loadAnywayInner: { borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  loadAnywayNote: { fontSize: FONT_SIZE.small, marginTop: 2 },
  progressBox: { marginTop: 10 },
  warningText: { color: COLOR_B78A26, marginTop: 7 },
  statusRow: { flexDirection: 'row' },
  statusIcon: { width: 20 },
  statusText: { flex: 1, marginLeft: 10 },
  detailText: { marginTop: SPACING.xs },
  resultTitle: { fontWeight: '400' },
  resultImage: { width: '100%', height: 330 },
  questionText: { fontWeight: '400', marginTop: SPACING.sm },
  reviewRow: { flexDirection: 'row', marginTop: 10 },
});



type Status = 'wait' | 'run' | 'ok' | 'warn' | 'fail';
type TestItem = { key: string; title: string; status: Status; detail: string };
const TITLES = [
  ['files', 'Model and supporting files'],
  ['ram', 'Available memory'],
  ['engine', 'Image engine loaded'],
  ['diffusion', 'Diffusion / generation progress'],
  ['output', 'Rendered image and prompt accuracy'],
] as const;
const emptyItems = (): TestItem[] => TITLES.map(([key, title]) => ({ key, title, status: 'wait', detail: '' }));
const SMILE = 'A single simple flat yellow smiley face icon: one bright yellow round circle with two small black dot eyes and one curved black smiling mouth, centered on a plain white background, clean vector art, no text.';
const fmt = (s: number) => `${Math.floor(s / 60)}m ${s % 60}s`;
function settingsFor(model: ONNXImageModel, mode: ImageTestMode) {
  return imageTestPreset(model, mode, useAppStore.getState().settings);
}

export const ImageModelTestScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const id: string | undefined = route.params?.modelId;
  const model = useAppStore(s => s.downloadedImageModels.find(m => m.id === id));
  const [testMode, setTestMode] = useState<ImageTestMode>('smoke');
  const [includeLoRA, setIncludeLoRA] = useState(false);
  const [includeUpscaler, setIncludeUpscaler] = useState(false);
  const [items, setItems] = useState<TestItem[]>(emptyItems);
  const [running, setRunning] = useState(false);
  // Memory refusal can be overridden, the same "Load Anyway" the chat offers.
  const [canForce, setCanForce] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [diffusionStep, setDiffusionStep] = useState(0);
  const [runtime, setRuntime] = useState<NativeImageRuntimeStatus | null>(null);
  const [probingGpu, setProbingGpu] = useState(false);
  const [gpuDiagnostic, setGpuDiagnostic] = useState<{
    enumerated: boolean;
    androidVulkanFeature: boolean;
    backend: string;
    detail: string;
    nativeOutput: string;
  } | null>(null);
  const [gpuProbeError, setGpuProbeError] = useState<string | null>(null);
  const [cpuState, setCpuState] = useState<'active' | 'idle' | 'unknown'>('unknown');
  const previousTicks = useRef<number | null>(null);
  const [result, setResult] = useState<GeneratedImage | null>(null);
  const [decision, setDecision] = useState<'engine' | 'review' | 'pass' | 'wrong' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const started = useRef(0);
  const inProgress = useRef(false);
  const generating = useRef(false);
  const cancelRequested = useRef(false);
  const gone = useRef(false);

  useEffect(() => () => {
    gone.current = true;
    cancelRequested.current = true;
    if (generating.current) void localDreamGeneratorService.cancelGeneration().catch(logIgnored('generating.current) void localDreamGeneratorService.cancelGeneration()'));
  }, []);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started.current) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (!running || model?.backend !== 'sdcpp') return;
    let disposed = false;
    let polling = false;
    const poll = async () => {
      if (polling || !generating.current || cancelRequested.current) return;
      polling = true;
      try {
        const status = await localDreamGeneratorService.getNativeImageRuntimeStatus();
        if (disposed || gone.current || !generating.current || !status) return;
        setRuntime(status);
        if (status.step > 0) setDiffusionStep(prev => Math.max(prev, status.step));
        if (status.cpuTicks >= 0) {
          const previous = previousTicks.current;
          if (previous !== null) setCpuState(status.cpuTicks > previous ? 'active' : 'idle');
          previousTicks.current = status.cpuTicks;
        } else {
          setCpuState('unknown');
        }
      } finally { polling = false; }
    };
    void poll();
    const timer = setInterval(() => { void poll(); }, 12000);
    return () => { disposed = true; clearInterval(timer); };
  }, [running, model?.backend]);

  const checkGpu = async () => {
    if (running || probingGpu || gone.current) return;
    setProbingGpu(true);
    setGpuDiagnostic(null);
    setGpuProbeError(null);
    try {
      const diagnostic = await localDreamGeneratorService.getNativeImageGpuDiagnostics();
      if (!gone.current) setGpuDiagnostic(diagnostic);
    } catch (error: any) {
      if (!gone.current) setGpuProbeError(error?.message || String(error));
    } finally {
      if (!gone.current) setProbingGpu(false);
    }
  };

  const update = (key: string, status: Status, detail: string) => {
    if (!gone.current) setItems(prev => prev.map(item => item.key === key ? { ...item, status, detail } : item));
  };
  const doTest = async (force = false) => {
    if (!model || inProgress.current) return;
    inProgress.current = true;
    setCanForce(false);
    cancelRequested.current = false;
    started.current = Date.now();
    setItems(emptyItems());
    setFailure(null);
    setDecision(null);
    setResult(null);
    setElapsed(0);
    setDiffusionStep(0);
    setRuntime(null);
    setCpuState('unknown');
    previousTicks.current = null;
    setRunning(true);
    const cfg = settingsFor(model, testMode);
    try {
      if (imageGenerationService.getState().isGenerating || await localDreamGeneratorService.isGenerating()) {
        throw new Error('An image is already being generated. Finish or cancel it first.');
      }
      update('files', 'run', 'Checking model family and attached components…');
      if (!isRunnableNativeModel(model)) {
        throw new Error(`Unsupported architecture: ${imageFamilyDisplay(model.nativeImageFamily)}`);
      }
      const missing = getMissingImageSupportGuides(model);
      if (missing.length) {
        throw new Error(`${imageFamilyDisplay(model.nativeImageFamily) 
          } needs: ${missing.map(item => item.label).join(', ') 
          }. Open My models for direct links and attachment controls.`);
      }
      update('files', model.nativeImageFamily === 'unknown' ? 'warn' : 'ok',
        `${(model.nativeImageFamily || model.backend || 'image').toUpperCase() 
        } family. LoRAs ${includeLoRA ? 'on' : 'off' 
        }; upscaler ${includeUpscaler ? 'on' : 'off'}.`);
      if (cancelRequested.current) return;

      update('ram', 'run', 'Checking available RAM…');
      const mem = await activeModelService.checkMemoryForModel(model.id, 'image');
      if (!mem.canLoad && !force) { setCanForce(true); throw new Error('The model exceeds the safe memory budget. Free RAM, choose a smaller model, or tap Load anyway.'); }
      update('ram', !mem.canLoad || mem.severity === 'warning' ? 'warn' : 'ok', `${!mem.canLoad ? 'Forced. ' : '' 
        }Estimated ${mem.requiredMemoryGB.toFixed(1)} GB required, ${ 
        mem.availableMemoryGB.toFixed(1)} GB usable.`);
      if (cancelRequested.current) return;

      update('engine', 'run', 'Selecting and checking image accelerator…');
      const imageDecision = await selectImageAccelerator(
        model.backend || 'mnn', { mode: imageComputeMode(useAppStore.getState().settings) }, {
          vulkan: () => localDreamGeneratorService.getNativeImageGpuDiagnostics(),
          sdOpencl: () => localDreamGeneratorService.getNativeImageGpuDiagnostics('opencl'),
          opencl: () => hardwareService.getOpenCLCapability(),
          npu: async () => (await hardwareService.getSoCInfo()).hasNPU,
        },
      );
      if (cancelRequested.current) return;
      update('engine', 'run', `${imageDecision.note}. Loading model…`);
      const t0 = Date.now();
      await activeModelService.loadImageModel(model.id, undefined, force ? { override: true } : undefined);
      if (cancelRequested.current) return;
      if (!await localDreamGeneratorService.isModelLoaded()) throw new Error('The image engine did not report a loaded model.');
      const backend = await localDreamGeneratorService.getLoadedBackend();
      update('engine', 'ok', `${(backend || model.backend || 'unknown').toUpperCase() 
        } / ${imageDecision.selected.toUpperCase() 
        } selected in ${((Date.now() - t0) / 1000).toFixed(1) 
        }s. Loading alone does not prove that the checkpoint will render.`);

      update('diffusion', 'run', 'Initializing diffusion. The first step may take several minutes…');
      generating.current = true;
      const image = await localDreamGeneratorService.generateImage({
        ...cfg, prompt: SMILE, seed: 42,
        negativePrompt: model.nativeImageFamily === 'flux' ? '' : 'blurry, distorted, watermark, text',
        useOpenCL: imageDecision.useOpenCL,
        ...(imageDecision.computeBackend ? { computeBackend: imageDecision.computeBackend } : {}),
        previewInterval: 0,
        skipLoRA: !includeLoRA, skipUpscaler: !includeUpscaler,
        threads: useAppStore.getState().settings.imageThreads ?? 4,
      }, progress => {
        if (cancelRequested.current || gone.current) return;
        setDiffusionStep(progress.step);
        update('diffusion', 'run', `Step ${progress.step}/${ 
          progress.totalSteps || cfg.steps}; ${fmt(Math.floor((Date.now() - started.current) / 1000))}`);
      });
      generating.current = false;
      if (cancelRequested.current) return;
      if (!image?.imagePath) throw new Error('Diffusion finished without creating an image.');
      update('diffusion', 'ok', `${cfg.steps} diffusion steps requested and PNG output returned.`);

      update('output', 'run', 'Checking the generated image…');
      const filePath = image.imagePath.replace(/^file:\/\//, '');
      if (!await RNFS.exists(filePath)) throw new Error('The engine reported success, but the image file is missing.');
      const info = await RNFS.stat(filePath);
      const pngHeader = await RNFS.read(filePath, 8, 0, 'base64');
      if (Number(info.size) < 64 || pngHeader !== 'iVBORw0KGgo=') {
        throw new Error('The output is too small or does not contain a valid PNG header.');
      }
      if (!gone.current) { setResult(image); setDecision(testMode === 'smoke' ? 'engine' : 'review'); }
      update('output', testMode === 'smoke' ? 'ok' : 'warn',
        `${image.width}x${image.height} PNG (${ 
        Math.round(Number(info.size) / 1024)} KB). ${ 
        testMode === 'smoke' ? 'Native 1-step engine test passed; artistic quality was not tested.' :
          'Confirm the subject visually before marking success.'}`);
    } catch (err: any) {
      if (!cancelRequested.current && !gone.current) {
        const message = err?.message || String(err || 'Image generation failed');
        if (!force && isOverridableMemoryError(err)) setCanForce(true);
        setFailure(message);
        setItems(prev => {
          const current = prev.find(step => step.status === 'run');
          return current ? prev.map(step => step.key === current.key ?
            { ...step, status: 'fail', detail: message } : step) : prev;
        });
      }
    } finally {
      generating.current = false;
      inProgress.current = false;
      if (!gone.current) {
        setElapsed(Math.floor((Date.now() - started.current) / 1000));
        setRunning(false);
      }
    }
  };
  const stop = async () => {
    cancelRequested.current = true;
    update('diffusion', 'warn', 'Cancellation requested…');
    if (generating.current) await localDreamGeneratorService.cancelGeneration().catch(logIgnored('enerating.current) await localDreamGeneratorService.cancelGeneration()'));
  };

  const cfg = model ? settingsFor(model, testMode) : null;
  const card = { backgroundColor: colors.surface, borderRadius: 12, padding: 14, marginBottom: 10 };
  const bordered = (color: string) => ({
    borderColor: color, borderWidth: 1, borderRadius: 9, minHeight: SIZES.touchTarget, justifyContent: 'center' as const, padding: 10, marginRight: 8,
  });
  const tone = (status: Status) => status === 'ok' ? (colors.success || HUE.leaf) :
    status === 'fail' ? colors.error : status === 'warn' ? HUE.brass :
    status === 'run' ? colors.primary : colors.textMuted;
  const imageUri = result?.imagePath ?
    (result.imagePath.startsWith('file://') ? result.imagePath : `file://${result.imagePath}`) : '';

  return (
    <SafeAreaView style={[uiStyles.fill, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={uiStyles.header}>
        <TouchableOpacity accessibilityLabel="Go back" accessibilityRole="button" onPress={() => navigation.goBack()} style={uiStyles.backButton}>
          <Icon name="arrow-left" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[{ color: colors.text }, uiStyles.headerTitle]} accessibilityRole="header">Test image model</Text>
      </View>
      <ScrollView contentContainerStyle={uiStyles.content}>
        {!model ? <ErrorState message="Image model not found" retry={{ label: 'Go back', onPress: () => navigation.goBack() }} /> : <>
          <View style={card}>
            <Text style={[{ color: colors.text }, uiStyles.modelName]}>{model.name}</Text>
            <Text style={[{ color: colors.textSecondary }, uiStyles.testNote]}>Fixed test: yellow smiley face, seed 42, no LLM prompt rewriting.</Text>
            <View style={uiStyles.modeRow}>
              {([
                ['smoke', '1-step engine test'],
                ['quick', 'Short render'],
                ['quality', 'Quality render'],
              ] as const).map(([key, label]) => (
                <TouchableOpacity key={key} disabled={running} accessibilityRole="button" accessibilityLabel={`${label} test mode`} accessibilityState={{ selected: testMode === key, disabled: running }}
                  onPress={() => setTestMode(key)}
                  style={bordered(testMode === key ? colors.primary : colors.border)}>
                  <Text style={{ color: testMode === key ? colors.primary : colors.textSecondary }}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[{ color: colors.textMuted }, uiStyles.spaceTop]}>
              {cfg?.width}x{cfg?.height} ? {cfg?.steps} steps ? CFG {cfg?.guidanceScale}
              {testMode === 'smoke' ? '. Only checks engine inference; image quality will be poor.' :
                testMode === 'quick' ? '. Low-step diagnostic; image quality is not representative.' :
                  '. Full quality uses much more RAM and may take a long time on CPU.'}
            </Text>
            {model.backend === 'sdcpp' && <>
              <View style={uiStyles.switchRow}>
                <Text style={[{ color: colors.text }, uiStyles.fill]}>Include style LoRAs</Text>
                <Switch accessibilityLabel="Include style LoRAs" disabled={running} value={includeLoRA} onValueChange={setIncludeLoRA} />
              </View>
              <View style={uiStyles.switchRowTight}>
                <Text style={[{ color: colors.text }, uiStyles.fill]}>Include ESRGAN upscaler</Text>
                <Switch accessibilityLabel="Include ESRGAN upscaler" disabled={running} value={includeUpscaler} onValueChange={setIncludeUpscaler} />
              </View>
              <Text style={[{ color: colors.textMuted }, uiStyles.smallText]}>Both off by default. RealESRGAN_x4plus.pth is a 4x upscaler, not a style LoRA.</Text>
              <TouchableOpacity disabled={running || probingGpu} onPress={checkGpu} accessibilityRole="button" accessibilityLabel={probingGpu ? 'Checking GPU hardware' : 'Check GPU without loading Anima'} accessibilityState={{ disabled: running || probingGpu }}
                style={[bordered(colors.primary), uiStyles.centeredTop]}>
                <Text style={[{ color: colors.primary }, uiStyles.buttonLabel]}>
                  {probingGpu ? 'Checking GPU hardware…' : 'Check GPU without loading Anima'}
                </Text>
              </TouchableOpacity>
              {gpuDiagnostic && (
                <View style={uiStyles.probeResult}>
                  <Text selectable style={[{ color: gpuDiagnostic.enumerated ? colors.text : colors.error }, uiStyles.smallText]}>
                    {describeGpuProbe(gpuDiagnostic)}
                  </Text>
                  <Text selectable style={[{ color: colors.textMuted }, uiStyles.smallText]}>
                    Graphics support: {gpuDiagnostic.androidVulkanFeature ? 'yes' : 'not advertised'}.
                    {' '}Backend: {gpuDiagnostic.backend}.
                    {' '}Native log: {gpuDiagnostic.nativeOutput}
                  </Text>
                  <TouchableOpacity onPress={() => {
                    void Share.share({ message:
                      `Atlantis GPU probe - ${gpuDiagnostic.detail 
                      }\nDevice list: ${gpuDiagnostic.nativeOutput}` }).catch(() => {});
                  }} style={uiStyles.shareButton} accessibilityRole="button" accessibilityLabel="Share GPU diagnostics">
                    <Text style={[{ color: colors.primary }, uiStyles.smallText]}>Share GPU diagnostics</Text>
                  </TouchableOpacity>
                </View>
              )}
              {gpuProbeError && <ErrorState message={`GPU check error: ${describeGpuProbeError(gpuProbeError)}`} retry={{ label: 'Check again', onPress: () => { void checkGpu(); }, disabled: probingGpu }} />}
            </>}
            <TouchableOpacity onPress={running ? stop : () => doTest()} accessibilityRole="button" accessibilityLabel={running ? 'Cancel test' : decision || failure ? 'Test again' : 'Start test'} style={[uiStyles.centered, { backgroundColor: running ? colors.error : colors.primary }, uiStyles.primaryButton]}>
              <Text style={uiStyles.primaryButtonText}>
                {running ? `Cancel test · ${fmt(elapsed)}` : decision || failure ? 'Test again' : 'Start test'}
              </Text>
            </TouchableOpacity>
            {canForce && !running && (
              <TouchableOpacity testID="model-test-load-anyway" onPress={() => doTest(true)} accessibilityRole="button" style={[uiStyles.loadAnywayButton, { borderColor: colors.error }, uiStyles.loadAnywayInner]} accessibilityLabel={"Load anyway"} >
                <Text style={{ color: colors.error }}>Load anyway</Text>
                <Text style={[{ color: colors.textMuted }, uiStyles.loadAnywayNote]}>May close other apps or crash if memory runs out</Text>
              </TouchableOpacity>
            )}
            {model.backend === 'sdcpp' && running && elapsed >= 30 && (
              <View style={uiStyles.progressBox}>
                <Text selectable style={[{ color: colors.textSecondary }, uiStyles.smallText]}>
                  Native process: {runtime?.running ? 'alive' : 'starting or unavailable'}.
                  {' '}Compute: {runtime?.computeBackend || 'detecting'}.
                  {' '}Precision: {runtime?.weightPrecision || 'detecting'}.
                  {' '}Stage: {runtime?.stage || 'awaiting diagnostics'}.
                  {' '}Step: {runtime?.step ?? diffusionStep}/{runtime?.totalSteps || cfg?.steps}.
                  {' '}Host CPU: {cpuState === 'active' ? 'active' :
                    cpuState === 'idle' ? 'no increase on last sample' : 'unavailable'}.
                  {' '}{runtime?.deviceLabel || ''}.
                  {runtime?.secondsSinceStep !== undefined && runtime.secondsSinceStep >= 0
                    ? ` Last completed step ${Math.round(runtime.secondsSinceStep)} seconds ago.`
                    : ' No completed diffusion step reported yet.'}
                  {runtime?.secondsSinceLog !== undefined && runtime.secondsSinceLog >= 0
                    ? ` Last engine output ${Math.round(runtime.secondsSinceLog)} seconds ago.` : ''}
                </Text>
                {elapsed >= 120 && (
                  <Text style={uiStyles.warningText}>
                    {runtime?.computeBackend?.includes('Vulkan') || runtime?.computeBackend?.includes('OpenCL')
                      ? runtime.secondsSinceLog >= 60
                        ? 'GPU process has produced no recent output. GPU execution cannot be confirmed; it may be stalled. Try cancelling or switching to CPU explicitly.'
                        : 'GPU requested; recent native output is not proof of successful GPU compute. Check whether diffusion steps advance.'
                      : cpuState === 'active'
                        ? 'Native CPU use is increasing; it is computing, even if progress is unchanged.'
                        : 'Step progress has not advanced. This may be slow or stalled. Cancel and try the 1-step test or a smaller quantized model.'}
                  </Text>
                )}
              </View>
            )}
          </View>
          {items.map(item => <View key={item.key} style={[card, uiStyles.statusRow]}>
            {item.status === 'run' ?
              <ActivityIndicator size="small" color={colors.primary} style={uiStyles.statusIcon} /> :
              <Icon name={item.status === 'ok' ? 'check-circle' : item.status === 'fail' ?
                'x-circle' : item.status === 'warn' ? 'alert-triangle' : 'circle'}
                size={20} color={tone(item.status)} />}
            <View style={uiStyles.statusText}>
              <Text style={[{ color: colors.text }, uiStyles.buttonLabel]}>{item.title}</Text>
              {!!item.detail && <Text style={[{ color: colors.textSecondary }, uiStyles.detailText]}>{item.detail}</Text>}
            </View>
          </View>)}
          {!!failure && <View style={card}><ErrorState message={`Test failed: ${failure}`} /></View>}
          {!!result && <View style={card}>
            <Text style={[{ color: colors.text }, uiStyles.resultTitle]}>Generated image · {fmt(elapsed)}</Text>
            <Image source={{ uri: imageUri }} resizeMode="contain" accessibilityLabel="Generated test image"
              style={[uiStyles.resultImage, { backgroundColor: colors.background }, uiStyles.spaceTop]} />
            <Text style={[{ color: colors.textSecondary }, uiStyles.spaceTop]}>{SMILE}</Text>
            {decision === 'engine' && <Text style={[{ color: colors.success || HUE.leaf }, uiStyles.spaceTop]}>
              Native engine completed one diffusion step and saved a PNG. This does not
              test prompt accuracy; select Short render or Quality render for that.
            </Text>}
            {decision === 'review' && <Text style={[{ color: colors.text }, uiStyles.questionText]}>
              Does it actually show a yellow smiley face?
            </Text>}
            {decision === 'pass' && <Text style={[{ color: colors.success || HUE.leaf }, uiStyles.spaceTop]}>
              Visual test passed. The prompt was followed.
            </Text>}
            {decision === 'wrong' && <Text style={[{ color: colors.error }, uiStyles.spaceTop]}>
              PNG is valid but prompt accuracy failed. Try quality mode without LoRAs or upscaling.
              The model architecture and text conditioning may need investigation.
            </Text>}
            {decision === 'review' && <View style={uiStyles.reviewRow}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Mark image looks correct" onPress={() => {
                setDecision('pass'); update('output', 'ok', 'PNG valid; user confirmed the subject.');
              }} style={bordered(colors.primary)}>
                <Text style={{ color: colors.primary }}>Looks correct</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Mark image wrong" onPress={() => {
                setDecision('wrong'); update('output', 'fail', 'PNG valid but prompt not followed.');
              }} style={bordered(colors.error)}>
                <Text style={{ color: colors.error }}>Wrong image</Text>
              </TouchableOpacity>
            </View>}
          </View>}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
};