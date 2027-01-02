/**
 * Llama + LiteRT advanced text-generation panels for the Model Settings screen.
 *
 * The actual controls (backend, layers, flash attention, KV cache, aggressive
 * loading, CPU threads, batch size) are the SHARED section components in
 * ../../components/settings/textGenAdvancedSections — the SAME ones the in-chat
 * Generation Settings modal renders. This file only composes them + the two plain
 * sampling sliders. There is no second copy of the controls to drift from.
 */
import React from 'react';
import { SliderSetting } from '../../components/SliderSetting';
import { useAppStore } from '../../stores';
import {
  BackendSelector,
  LiteRTBackendSelector,
  FlashAttentionToggle,
  KvCacheTypeToggle,
  ModelLoadingModeSelector,
  WarmUpToggle,
  PreStageToggle,
  VisionOnDemandToggle,
  MtpToggle,
  SafeModelLoadingToggle,
  TrimToolsToggle,
  CpuThreadsSlider,
  BatchSizeSlider,
} from '../../components/settings/textGenAdvancedSections';
import { boundedValue } from './modelValues';

const TOP_P_RANGE = { min: 0.1, max: 1 } as const;
const REPEAT_PENALTY_RANGE = { min: 1, max: 2 } as const;

export const TextGenerationAdvanced: React.FC = () => {
  const { settings, updateSettings } = useAppStore();

  return (
    <>
      <SliderSetting
        testID="llama-top-p"
        label="Top P"
        description="Nucleus sampling threshold"
        value={boundedValue(settings?.topP, 0.9, TOP_P_RANGE)}
        min={0.1} max={1.0} step={0.05} decimals={2}
        onChange={(value) => updateSettings({ topP: value })}
      />

      <SliderSetting
        testID="repeat-penalty"
        label="Repeat Penalty"
        description="Penalize repeated tokens"
        value={boundedValue(settings?.repeatPenalty, 1.1, REPEAT_PENALTY_RANGE)}
        min={1.0} max={2.0} step={0.05} decimals={2}
        onChange={(value) => updateSettings({ repeatPenalty: value })}
      />

      <CpuThreadsSlider />
      <BatchSizeSlider />
      <BackendSelector />
      <FlashAttentionToggle />
      <KvCacheTypeToggle />
      <ModelLoadingModeSelector />
      <WarmUpToggle />
      <PreStageToggle />
      <VisionOnDemandToggle />
      <MtpToggle />
      <SafeModelLoadingToggle />
      <TrimToolsToggle />
    </>
  );
};

export const LiteRTTextGenerationAdvanced: React.FC = () => {
  const { settings, updateSettings } = useAppStore();

  return (
    <>
      <SliderSetting
        testID="litert-top-p"
        label="Top P"
        description="Nucleus sampling threshold"
        value={boundedValue(settings?.liteRTTopP, 0.9, TOP_P_RANGE)}
        min={0.1} max={1.0} step={0.05} decimals={2}
        onChange={(value) => updateSettings({ liteRTTopP: value })}
      />

      <LiteRTBackendSelector />
      <ModelLoadingModeSelector />
      <WarmUpToggle />
      <MtpToggle />
      <TrimToolsToggle />
    </>
  );
};
