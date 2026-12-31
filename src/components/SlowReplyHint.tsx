import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';
import { useNudges } from '../atlasTools/nudges';
import { shouldOfferFirstTest, shouldSuggestTuning, useSlowHint, useSpeedStats, useTuned, withModelMemory } from '../atlasTools/speed';
import { slowCause, type SlowCause } from '../atlasTools/slowCause';
import { hardwareService } from '../services/hardware';
import { vulkanEngine } from '../services/vulkanEngine';
import { localGpuInfo } from '../services/engines';
import { FONT_SIZE } from '../constants';
import { currentTarget } from '../platform/featureSupport';
import { ICON_BUTTON } from '../constants/touch';

/**
 * One line above the message box when this model has been slow on a few replies. It says WHY when the settings show it
 * (the GPU is slower than the CPU here, or too many threads) with a one-tap fix, and otherwise offers the settings test.
 * Goes away once the model was tuned, or when dismissed.
 */
export const SlowReplyHint: React.FC = () => {
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const modelId = useAppStore((s) => s.downloadedModels.find((m) => m.id === s.activeModelId && m.engine === 'llama')?.id ?? null);
  const showUsage = !!useAppStore((s) => s.settings.showGenerationDetails);
  const speed = useSpeedStats((s) => (modelId ? s.byModel[modelId] : undefined));
  const tuned = useTuned((s) => !!(modelId && s.at[modelId]));
  const dismissed = useSlowHint((s) => !!(modelId && s.off[modelId]));
  const writing = useChatStore((s) => s.isStreaming || s.isThinking);
  const tipsOn = useNudges((s) => s.speedTips);
  const busy = writing || !tipsOn; // while a reply is being written, or when tips are switched off, nothing is offered
  // What THIS model runs with: the global settings, with the threads and backend its own speed test kept (withModelMemory), as the load does.
  const memory = useTuned((s) => (modelId ? s.memory[modelId] : undefined));
  const threads = useAppStore((s) => withModelMemory(s.settings, modelId ?? undefined).nThreads ?? 0);
  const backend = useAppStore((s) => withModelMemory(s.settings, modelId ?? undefined).inferenceBackend);
  void memory; // read so the hint follows a change to the model's own result
  const [cause, setCause] = useState<SlowCause | null>(null);
  const slow = !busy && !!modelId && shouldSuggestTuning({ modelId, speed, tuned, dismissed });
  // The speed test tip (which times CPU, GPU and NPU) belongs to the advanced AI usage details. Normal chat shows no benchmark prompt.
  const firstTest = showUsage && !busy && !!modelId && shouldOfferFirstTest({ modelId, speed, tuned, dismissed });
  const show = slow;

  useEffect(() => {
    if (!show) return;
    let live = true;
    Promise.all([vulkanEngine.isSlowTextGpu(), hardwareService.getRecommendedThreadCount()]).then(([slowGpu, recommendedThreads]) => {
      const gpu = localGpuInfo();
      if (live) setCause(slowCause({ gpuOn: gpu.gpu, gpuBackend: gpu.gpuBackend, slowGpu, threads, recommendedThreads }));
    }).catch(() => undefined);
    return () => { live = false; };
  }, [show, threads, backend]);

  if (firstTest) {
    const android = currentTarget() === 'android';
    const where = currentTarget() === 'windows' ? 'computer' : 'device';
    return (
      <View style={styles.row} testID="first-test-hint">
        <Icon name="zap" size={11} color={colors.textMuted} />
        <Text style={[styles.text, { color: colors.textMuted }]}>{android ? 'Atlantis can time this model on the CPU, GPU and NPU of this phone and keep the fastest (about a minute).' : `Atlantis can time this model on the CPU and GPU of this ${where} and keep the fastest (about a minute).`}</Text>
        <TouchableOpacity onPress={() => navigation.navigate('ModelTest', { modelId })} accessibilityLabel={android ? "Test this model's speed on this phone" : `Test this model's speed on this ${where}`} testID="first-test-run">
          <Text style={[styles.text, { color: colors.primary }]}>Test speed</Text>
        </TouchableOpacity>
        <TouchableOpacity style={ICON_BUTTON} onPress={() => useSlowHint.getState().dismiss(modelId!)} accessibilityLabel="Hide this tip" testID="first-test-dismiss">
          <Icon name="x" size={12} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
    );
  }
  if (!show) return null;
  const fix = cause?.action;
  return (
    <View style={styles.row} testID="slow-reply-hint">
      <Icon name="zap" size={11} color={colors.textMuted} />
      <Text style={[styles.text, { color: colors.textMuted }]}>Replies are slow here{showUsage ? ` (${speed!.decode.toFixed(1)} tok/s)` : ''}{cause ? `: ${cause.text}.` : '.'}</Text>
      {!!fix && (
        <TouchableOpacity onPress={() => { useAppStore.getState().updateSettings(fix.patch); setCause(null); }} accessibilityLabel={fix.label} testID="slow-reply-hint-fix">
          <Text style={[styles.text, { color: colors.primary }]}>{fix.label}</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity onPress={() => navigation.navigate('ModelTest', { modelId })} accessibilityLabel="Find faster settings for this model">
        <Text style={[styles.text, { color: colors.primary }]}>Find faster settings</Text>
      </TouchableOpacity>
      <TouchableOpacity style={ICON_BUTTON} onPress={() => useSlowHint.getState().dismiss(modelId!)} accessibilityLabel="Hide this tip" testID="slow-reply-hint-dismiss">
        <Icon name="x" size={12} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', paddingVertical: 3, paddingHorizontal: 12, gap: 6 },
  text: { fontSize: FONT_SIZE.caption },
});
