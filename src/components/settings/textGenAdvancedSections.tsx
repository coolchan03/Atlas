import { logIgnored } from '../../utils/logIgnored';
/**
 * Advanced text-generation setting sections — the SINGLE shared implementation
 * used by BOTH the Model Settings screen and the in-chat Generation Settings
 * modal. Previously each surface hand-rolled these (two copies of the backend
 * selector, KV-cache toggle, etc.) which drifted in copy, labels, and spacing.
 *
 * Presentation: the pill-button design (segmented control). Data + behavior come
 * from the single useTextGenerationAdvanced hook + useAppStore, so the values and
 * the residency/cache logic are already single-source; this collapses the VIEW to
 * match. Adding a new backend or setting means editing ONE place.
 */
import React, { useEffect, useState } from 'react';
import { Platform, View, Text, TouchableOpacity } from 'react-native';
import { SliderSetting } from '../SliderSetting';
import { useThemedStyles } from '../../theme';
import { useAppStore } from '../../stores';
import { CacheType, InferenceBackend, LiteRTBackend, INFERENCE_BACKENDS } from '../../types';
import {
  useTextGenerationAdvanced,
  CACHE_TYPE_DESCRIPTIONS,
  GPU_LAYERS_MAX,
  CACHE_TYPE_OPTIONS,
} from '../../hooks/useTextGenerationAdvanced';
import { hardwareService } from '../../services/hardware';
import { isLocalModelLoaded, localGpuInfo } from '../../services/engines';
import { describeOffload } from '../../services/gpuOffload';
import { createTextGenAdvancedStyles } from './textGenAdvancedStyles';
import { buildFeature, type BuildFeatureId } from '../../services/buildCapabilities';
import { currentTarget } from '../../platform/featureSupport';
import { recoverFromPreviousRun, describeLoadHealth, clearCrashHistory } from '../../services/loadGuard';
import { noteLastExit, explainExit } from '../../services/exitReasons';
import { backendAdvice, useSpeedStats } from '../../atlasTools/speed';

const isAndroid = Platform.OS === 'android';

// ─── Reusable pill row ─────────────────────────────────────────────────────────

interface PillOption<T extends string> {
  id: T;
  label: string;
}

/** A labelled segmented control: title + description + a row of pill buttons.
 *  The one place the pill markup lives, so every setting renders identically. */
function SegmentedRow<T extends string>(props: {
  label: string;
  description: string;
  options: PillOption<T>[];
  current: T;
  onSelect: (id: T) => void;
  testIdFor?: (id: T) => string;
  isDisabled?: (id: T) => boolean;
  children?: React.ReactNode;
}): React.ReactElement {
  const styles = useThemedStyles(createTextGenAdvancedStyles);
  const { label, description, options, current, onSelect, testIdFor, isDisabled, children } = props;
  return (
    <View style={styles.container}>
      <View style={styles.info}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.desc}>{description}</Text>
      </View>
      <View style={styles.buttons}>
        {options.map(o => {
          const active = current === o.id;
          return (
            <TouchableOpacity
              key={o.id}
              testID={testIdFor?.(o.id)}
              style={[styles.button, active && styles.buttonActive]}
              disabled={isDisabled?.(o.id)}
              onPress={() => onSelect(o.id)} accessibilityLabel={`${o.label}${active ? ", selected" : ""}`}>
              <Text style={[styles.buttonText, active && styles.buttonTextActive]}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {children}
    </View>
  );
}

const BOOL_OPTIONS: PillOption<'off' | 'on'>[] = [
  { id: 'off', label: 'Off' },
  { id: 'on', label: 'On' },
];

// ─── Inference Backend ─────────────────────────────────────────────────────────

type BackendOption = { id: InferenceBackend; label: string; desc: string };

const IOS_BACKENDS: BackendOption[] = [
  { id: INFERENCE_BACKENDS.CPU, label: 'CPU', desc: 'Always available. Stable, predictable performance.' },
  { id: INFERENCE_BACKENDS.METAL, label: 'Metal', desc: 'Offload layers to GPU via Metal. Faster for larger models. Requires model reload.' },
];

// Automatic is the recommended choice; the others force one engine (each falls back to CPU
// with a visible reason if it cannot load the model).
const ANDROID_BASE_BACKENDS: BackendOption[] = [
  { id: INFERENCE_BACKENDS.AUTO, label: 'Automatic', desc: 'Recommended. Atlantis tries the NPU, then the GPU, then the CPU for each model.' },
  { id: INFERENCE_BACKENDS.HTP, label: 'NPU', desc: 'Force the Snapdragon NPU. Needs a Q1_0, Q2_0, Q4_0, Q4_1, Q5_0, Q5_1, Q8_0, IQ2_XXS, IQ4_NL, MXFP4, NVFP4, F8_E4M3 or Q2_K to Q6_K text model; other formats are refused.' },
  { id: INFERENCE_BACKENDS.OPENCL, label: 'OpenCL', desc: 'Force the OpenCL GPU (Adreno). Keeps tools and pictures.' },
  { id: INFERENCE_BACKENDS.CPU, label: 'CPU only', desc: 'Run without hardware acceleration. Always works, can be considerably slower.' },
];

const WINDOWS_BACKENDS: BackendOption[] = [
  { id: INFERENCE_BACKENDS.AUTO, label: 'Automatic', desc: 'The Windows app uses a supported GPU when available and falls back to the CPU when needed.' },
  { id: INFERENCE_BACKENDS.CPU, label: 'CPU only', desc: 'Run without GPU acceleration. Always works, but can be slower.' },
];

export function backendsForTarget(target: 'android' | 'web' | 'windows', platformOS: string): BackendOption[] {
  if (target === 'windows') return WINDOWS_BACKENDS;
  if (target === 'web') return []; // the browser engine picks the graphics card or processor itself
  return platformOS === 'ios' ? IOS_BACKENDS : ANDROID_BASE_BACKENDS;
}

/** What the currently loaded model actually got, never the requested number. */
function describeLoadedOffload(): string {
  if (!isLocalModelLoaded()) return 'Load a model to see how many layers run on the accelerator.';
  const info = localGpuInfo();
  if (!info.gpu) return 'Loaded model is running on the CPU (no accelerator layers).';
  return `Loaded model: ${describeOffload(info.gpuLayers, info.totalLayers ?? -1)} on ${info.gpuBackend || 'the accelerator'}.`;
}

export const BackendSelector: React.FC = () => {
  const styles = useThemedStyles(createTextGenAdvancedStyles);
  const { settings, updateSettings } = useAppStore();
  const { gpuLayersEffective } = useTextGenerationAdvanced();
  // An engine whose native library is not in this version of Atlas is shown as missing and cannot be picked.
  const needs: Partial<Record<InferenceBackend, BuildFeatureId>> = { [INFERENCE_BACKENDS.HTP]: 'npu', [INFERENCE_BACKENDS.OPENCL]: 'openclText' };
  const gone = (id: InferenceBackend): boolean => { const f = needs[id]; return !!f && !buildFeature(f).available; };
  const target = currentTarget();
  // An engine this platform can never run is not offered; Settings lists where it is.
  const options = backendsForTarget(target, Platform.OS).filter((b) => { const f = needs[b.id]; return !f || !buildFeature(f).elsewhere; });
  const backends: BackendOption[] = options
    .map((b) => (gone(b.id) ? { ...b, label: `${b.label} (missing)`, desc: buildFeature(needs[b.id] as BuildFeatureId).missing } : b));

  const defaultBackend = target === 'windows' ? INFERENCE_BACKENDS.AUTO : Platform.OS === 'ios' ? INFERENCE_BACKENDS.METAL : INFERENCE_BACKENDS.CPU;
  const savedBackend = settings.inferenceBackend ?? defaultBackend;
  // Vulkan is no longer a separate user choice: old saved settings behave as Automatic.
  const current = savedBackend === INFERENCE_BACKENDS.VULKAN ? INFERENCE_BACKENDS.AUTO : savedBackend;
  const showLayers = current !== INFERENCE_BACKENDS.CPU;
  const layersLabel = current === INFERENCE_BACKENDS.METAL ? 'GPU Layers (Metal)' : target === 'windows' ? 'GPU layers' : 'Accelerator Layer Limit';

  if (!options.length) return null;
  return (
    <SegmentedRow<InferenceBackend>
      label="Inference Backend"
      description={backends.find(b => b.id === current)?.desc ?? ''}
      options={backends}
      current={current}
      isDisabled={gone}
      onSelect={(id) => updateSettings({
        inferenceBackend: id,
        backendUserChosen: true,
        ...(id !== INFERENCE_BACKENDS.CPU && (settings.gpuLayers ?? 0) <= 0
          ? { gpuLayers: gpuLayersEffective }
          : {}),
      } as any)}
      testIdFor={(id) => `backend-${id}-button`}
    >
      {showLayers && (
        <View style={styles.layersInline}>
          <SliderSetting
            testID="gpu-layers-stepper"
            label={layersLabel}
            description={target === 'windows' ? 'Layers sent to the available GPU backend. Higher values use more GPU memory. Requires model reload.' : "Layers offloaded to the GPU/NPU. Higher is faster but uses more memory. Maximum safe offloads every layer this device's RAM allows. Requires model reload."}
            value={gpuLayersEffective}
            min={1} max={GPU_LAYERS_MAX} step={1}
            onChange={(value) => updateSettings({ gpuLayers: value })}
          />
          <View style={styles.buttons}>
            <TouchableOpacity
              testID="gpu-layers-max-button"
              style={[styles.button, gpuLayersEffective >= GPU_LAYERS_MAX && styles.buttonActive]}
              onPress={() => updateSettings({ gpuLayers: GPU_LAYERS_MAX })} accessibilityLabel="Use maximum safe GPU layers">
              <Text style={[styles.buttonText, gpuLayersEffective >= GPU_LAYERS_MAX && styles.buttonTextActive]}>
                Maximum safe
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.desc} testID="gpu-layers-actual">{describeLoadedOffload()}</Text>
        </View>
      )}
    </SegmentedRow>
  );
};

// ─── LiteRT Acceleration ─────────────────────────────────────────────────────

const LITERT_BACKENDS: { id: LiteRTBackend; label: string; desc: string }[] = [
  { id: 'gpu', label: 'GPU', desc: 'Run on GPU via OpenCL. Best performance on most devices.' },
  { id: 'cpu', label: 'CPU', desc: 'Always available. Use for battery savings or thermal relief.' },
];
const LITERT_NPU = { id: 'npu' as LiteRTBackend, label: 'NPU', desc: 'Snapdragon NPU: fastest and most power-efficient for models built for it (falls back to GPU, then CPU, if the model or this device does not support it).' };

export const LiteRTBackendSelector: React.FC = () => {
  const { settings, updateSettings } = useAppStore();
  const current = settings.liteRTBackend ?? 'gpu';
  const [hasNPU, setHasNPU] = useState(false);
  useEffect(() => { if (isAndroid) hardwareService.getSoCInfo().then(i => setHasNPU(i.hasNPU)).catch(() => undefined); }, []);
  const options = hasNPU ? [...LITERT_BACKENDS, LITERT_NPU] : LITERT_BACKENDS;
  return (
    <SegmentedRow<LiteRTBackend>
      label="Acceleration"
      description={options.find(b => b.id === current)?.desc ?? ''}
      options={options}
      current={current}
      onSelect={(id) => updateSettings({ liteRTBackend: id })}
      testIdFor={(id) => `litert-backend-${id}-button`}
    />
  );
};

// ─── Flash Attention ──────────────────────────────────────────────────────────

export const FlashAttentionToggle: React.FC = () => {
  const { updateSettings } = useAppStore();
  const { isFlashAttnOn, handleFlashAttnToggle } = useTextGenerationAdvanced();
  return (
    <SegmentedRow<'off' | 'on'>
      label="Flash Attention"
      description="Faster inference and lower memory. Required for quantized KV cache (q8_0/q4_0). Requires model reload."
      options={BOOL_OPTIONS}
      current={isFlashAttnOn ? 'on' : 'off'}
      onSelect={(id) => (id === 'on' ? updateSettings({ flashAttn: true }) : handleFlashAttnToggle(false))}
      testIdFor={(id) => `flash-attn-${id}-button`}
    />
  );
};

// ─── KV Cache Type ───────────────────────────────────────────────────────────

export const KvCacheTypeToggle: React.FC = () => {
  const styles = useThemedStyles(createTextGenAdvancedStyles);
  const { isFlashAttnOn, gpuForcesF16, displayCacheType, handleCacheTypeChange } = useTextGenerationAdvanced();
  return (
    <SegmentedRow<CacheType>
      label="KV Cache Type"
      description={CACHE_TYPE_DESCRIPTIONS[displayCacheType]}
      options={CACHE_TYPE_OPTIONS.map((ct: CacheType) => ({ id: ct, label: ct }))}
      current={displayCacheType}
      onSelect={handleCacheTypeChange}
      testIdFor={(ct) => `cache-type-${ct}-button`}
    >
      {gpuForcesF16 && displayCacheType !== 'f16' && (
        <Text style={styles.warning}>Your choice is saved. The current GPU backend runs an f16 cache, so {displayCacheType} applies when you use the CPU. Gemma 3n and Gemma 4 models always use f16 (they crash with a smaller cache).</Text>
      )}
      {!isFlashAttnOn && (
        <Text style={styles.warning}>
          Quantized cache (q8_0/q4_0) will auto-enable flash attention.
        </Text>
      )}
    </SegmentedRow>
  );
};

// ─── Aggressive Loading ───────────────────────────────────────────────────────

/**
 * Reads/writes the single `settings.aggressiveModelLoading` source of truth (the
 * residency manager is driven off it by loadPolicySync). Shared by the llama and
 * LiteRT panels on both surfaces.
 */
type ModelLoadingMode = 'conservative' | 'balanced' | 'aggressive';
const MODE_OPTIONS: PillOption<ModelLoadingMode>[] = [
  // Label is "Lean" (short enough to sit on one line in the 3-segment row); the underlying policy
  // id stays 'conservative' so nothing downstream changes.
  { id: 'conservative', label: 'Lean' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'aggressive', label: 'Aggressive' },
];

export const ModelLoadingModeSelector: React.FC = () => {
  const { settings, updateSettings } = useAppStore();
  // Single source of truth: the 3-mode setting, falling back to the legacy boolean.
  const current: ModelLoadingMode =
    settings.modelLoadingMode ?? (settings.aggressiveModelLoading ? 'aggressive' : 'balanced');
  return (
    <SegmentedRow<ModelLoadingMode>
      label="Model Loading"
      description="Lean keeps ONE model in memory at a time. Balanced keeps models loaded together when they fit and swaps when they do not. Aggressive commits a larger share of RAM so bigger models load. You can always Load Anyway if a model is refused."
      options={MODE_OPTIONS}
      current={current}
      onSelect={(id) => updateSettings({ modelLoadingMode: id })}
      testIdFor={(id) => `model-loading-mode-${id}-button`}
    />
  );
};

// ─── AI usage details ─────────────────────────────────────────────────────────

/** Advanced AI-usage switch: token counts, speed and reply time stay hidden in normal chat when it is off. */
export const ShowGenerationDetailsToggle: React.FC = () => {
  const { settings, updateSettings } = useAppStore();
  const styles = useThemedStyles(createTextGenAdvancedStyles);
  const on = !!settings.showGenerationDetails;
  return (
    <View>
      <SegmentedRow<'off' | 'on'>
        label="Show AI usage details"
        description="Show token counts, speed, reply time, and model details in chat. Off keeps chat clean."
        options={BOOL_OPTIONS}
        current={on ? 'on' : 'off'}
        onSelect={(id) => updateSettings({ showGenerationDetails: id === 'on' })}
        testIdFor={(id) => `show-gen-details-${id}-button`}
      />
      <Text style={[styles.desc, styles.note]} testID="token-reduction-note">
        Token saving is on: large tool results fold repeated lines or use a compact table for uniform JSON. Old chat context is trimmed before it is sent. Nothing leaves your device.
      </Text>
    </View>
  );
};

// ─── Vision file only when needed ─────────────────────────────────────────────

export const VisionOnDemandToggle: React.FC = () => {
  const { settings, updateSettings } = useAppStore();
  return (
    <SegmentedRow<'off' | 'on'>
      label="Picture file only when needed"
      description="A model that can see pictures normally loads its picture file with it, which uses extra memory all the time. When this is on the model loads without it, and the file is attached the first time a picture is used (a photo in chat, a scanned page, the Translator camera). That first picture takes a few seconds longer. The file is released after 3 quiet minutes. Takes effect the next time the model loads."
      options={BOOL_OPTIONS}
      current={settings.visionOnDemand ? 'on' : 'off'}
      onSelect={(id) => updateSettings({ visionOnDemand: id === 'on' })}
      testIdFor={(id) => `vision-on-demand-${id}-button`}
    />
  );
};

// ─── Warm-up after load ───────────────────────────────────────────────────────

export const PreStageToggle: React.FC = () => {
  const { settings, updateSettings } = useAppStore();
  return (
    <SegmentedRow<'off' | 'on'>
      label="Load picture model early"
      description="When you open the camera translator, load the picture model again if it was released from memory, so the first photo is not slower. Uses the model you already selected; it does not switch models. Skipped when memory is short."
      options={BOOL_OPTIONS}
      current={settings.preStageModels ? 'on' : 'off'}
      onSelect={(id) => updateSettings({ preStageModels: id === 'on' })}
      testIdFor={(id) => `pre-stage-${id}-button`}
    />
  );
};

export const WarmUpToggle: React.FC = () => {
  const { settings, updateSettings } = useAppStore();
  return (
    <SegmentedRow<'off' | 'on'>
      label="Warm up after loading"
      description="After a model loads, run one tiny silent reply so a GPU does its one-time setup now instead of during your first question. Only used when the GPU is on. If you send a message while it runs (it can take a while the first time), wait a moment and send again."
      options={BOOL_OPTIONS}
      current={settings.warmUpAfterLoad ? 'on' : 'off'}
      onSelect={(id) => updateSettings({ warmUpAfterLoad: id === 'on' })}
      testIdFor={(id) => `warm-up-${id}-button`}
    />
  );
};

// ─── Trim tools ───────────────────────────────────────────────────────────────

export const TrimToolsToggle: React.FC = () => {
  const { settings, updateSettings } = useAppStore();
  return (
    <SegmentedRow<'off' | 'on'>
      label="Send only the tools a message needs"
      description="The model reads every tool's description before it answers, which slows the first reply. With this on, only the tools your message could use (and ones already used in the chat) are sent. Turn it off to send every tool you have switched on, every time."
      options={BOOL_OPTIONS}
      current={settings.trimTools === false ? 'off' : 'on'}
      onSelect={(id) => updateSettings({ trimTools: id === 'on' })}
      testIdFor={(id) => `trim-tools-${id}-button`}
    />
  );
};

// ─── MTP (multi-token prediction) ─────────────────────────────────────────────

export const MtpToggle: React.FC = () => {
  const { settings, updateSettings } = useAppStore();
  return (
    <SegmentedRow<'off' | 'on'>
      label="Use MTP files"
      description="A model with an MTP file attached (My models, Add MTP file) drafts a few words ahead with it and the main model checks them, so replies can come faster. If the engine cannot start with the file, the model loads without it. Requires model reload."
      options={BOOL_OPTIONS}
      current={settings.useMtp === false ? 'off' : 'on'}
      onSelect={(id) => updateSettings({ useMtp: id === 'on' })}
      testIdFor={(id) => `use-mtp-${id}-button`}
    />
  );
};

// ─── Safe Model Loading ───────────────────────────────────────────────────────

/** Plain-language summary of the last model load, so nobody has to read raw logs to learn why a model closed the app. */
export const SafeModelLoadingToggle: React.FC = () => {
  const styles = useThemedStyles(createTextGenAdvancedStyles);
  const { settings, updateSettings } = useAppStore();
  const [health, setHealth] = useState(() => describeLoadHealth());
  const [diagnostics, setDiagnostics] = useState('');
  const refresh = async () => {
    const lines: string[] = [];
    try {
      await hardwareService.refreshMemoryInfo();
      lines.push(`Available RAM: ${hardwareService.getAvailableMemoryGB().toFixed(1)} / ${hardwareService.getTotalMemoryGB().toFixed(1)} GB`);
    } catch { lines.push('RAM measurement unavailable.'); }
    try {
      const exit = await noteLastExit();
      lines.push(exit ? `Previous exit: ${explainExit(exit)}` : 'No previous OS exit record.');
    } catch { lines.push('OS exit information unavailable.'); }
    const modelId = useAppStore.getState().activeModelId;
    if (modelId) {
      const advice = backendAdvice(useSpeedStats.getState().byConfig, modelId);
      lines.push(advice ?? 'Not enough measurements to recommend an accelerator.');
    }
    setHealth(describeLoadHealth());
    setDiagnostics(lines.join('\n'));
  };
  useEffect(() => {
    let alive = true;
    // The saved record is read once per launch; this also turns a crash from the previous run into a visible entry.
    recoverFromPreviousRun().then(() => { if (alive) setHealth(describeLoadHealth()); }).catch(logIgnored('recoverFromPreviousRun().then(() => { if'));
    return () => { alive = false; };
  }, []);
  const forget = async () => {
    await clearCrashHistory();
    setHealth(describeLoadHealth());
  };
  return (
    <SegmentedRow<'off' | 'on'>
      label="Safe Model Loading"
      description="Loads models on the CPU with no picture file and no MTP drafting, which are the parts most likely to close the app while a model starts. Nothing is deleted; turn it off to go back. Requires model reload."
      options={BOOL_OPTIONS}
      current={settings.safeModelLoading === true ? 'on' : 'off'}
      onSelect={(id) => updateSettings({ safeModelLoading: id === 'on' })}
      testIdFor={(id) => `safe-model-loading-${id}-button`}
    >
      <Text style={styles.desc} testID="load-health-summary">{health.summary}</Text>
      <Text style={styles.label}>Model health center</Text>
      <TouchableOpacity style={styles.button} testID="model-health-refresh" onPress={() => refresh().catch(logIgnored('refresh()'))} accessibilityLabel="Refresh diagnostics"><Text style={styles.buttonText}>Refresh diagnostics</Text></TouchableOpacity>
      {!!diagnostics && <Text style={styles.desc}>{diagnostics}</Text>}
      <TouchableOpacity style={styles.button} testID="model-health-safe-profile" onPress={() => updateSettings({ safeModelLoading: true, warmUpAfterLoad: false, contextLength: Math.min(settings.contextLength, 4096) })} accessibilityLabel="Use conservative profile, reload required"><Text style={styles.buttonText}>Use conservative profile (reload required)</Text></TouchableOpacity>
      {health.crashes.length > 0 && (
        <TouchableOpacity testID="forget-crash-history-button" style={styles.button} onPress={forget} accessibilityLabel="Forget crash history">
          <Text style={styles.buttonText}>Forget crash history</Text>
        </TouchableOpacity>
      )}
    </SegmentedRow>
  );
};

// ─── CPU Threads & Batch Size ────────────────────────────────────────────────

export const CpuThreadsSlider: React.FC = () => {
  const styles = useThemedStyles(createTextGenAdvancedStyles);
  const { settings, updateSettings } = useAppStore();
  const { cpuThreadsSliderValue, cpuThreadsDisplayValue, cpuCores } = useTextGenerationAdvanced();
  const auto = settings?.nThreads === 0;
  return (
    <View style={styles.container}>
      <SliderSetting
        testID="cpu-threads-stepper"
        label="CPU Threads"
        description={`Parallel threads for inference: ${cpuThreadsDisplayValue}. More than the ${cpuCores} cores this device has only slows it down.`}
        value={cpuThreadsSliderValue}
        min={1} max={Math.max(1, cpuCores)} step={1}
        onChange={(v) => updateSettings({ nThreads: v })}
      />
      <View style={styles.buttons}>
        <TouchableOpacity
          testID="cpu-threads-auto-button"
          style={[styles.button, auto && styles.buttonActive]}
          onPress={() => updateSettings({ nThreads: 0 })} accessibilityLabel="Use automatic CPU threads">
          <Text style={[styles.buttonText, auto && styles.buttonTextActive]}>Auto</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export const BatchSizeSlider: React.FC = () => {
  const styles = useThemedStyles(createTextGenAdvancedStyles);
  const { settings, updateSettings } = useAppStore();
  return (
    <View style={styles.container}>
      <SliderSetting
        testID="batch-size-stepper"
        label="Batch Size"
        description="Tokens processed per batch"
        value={settings.nBatch ?? 512}
        min={32} max={512} step={32}
        onChange={(v) => updateSettings({ nBatch: v })}
      />
    </View>
  );
};
