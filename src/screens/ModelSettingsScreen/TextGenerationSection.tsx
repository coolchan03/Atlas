import React, { useState } from 'react';
import { Text } from 'react-native';
import { AdvancedToggle, Card } from '../../components';
import { SliderSetting } from '../../components/SliderSetting';
import { useThemedStyles } from '../../theme';
import { useAppStore, selectIsLiteRT } from '../../stores';
import { hardwareService } from '../../services';
import { createStyles } from './styles';
import { TextGenerationAdvanced, LiteRTTextGenerationAdvanced } from './TextGenerationAdvanced';
import { ShowGenerationDetailsToggle } from '../../components/settings/textGenAdvancedSections';
import { boundedValue, formatContextValue } from './modelValues';

const formatMaxTokens = (v: number) => v >= 1024 ? `${(v / 1024).toFixed(1)}K` : String(v);
const SAVED_RANGE_NOTE = "The saved value is outside this model's range. Move the slider to save a new value.";

// ─── LiteRT Settings ─────────────────────────────────────────────────────────

const LiteRTTextSettings: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const { settings, updateSettings } = useAppStore();
  const modelMaxContext = useAppStore((s) => s.modelMaxContext);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const isLargeRam = hardwareService.getTotalMemoryGB() > 8;
  const contextMax = Math.max(512, modelMaxContext ?? (isLargeRam ? 32768 : 12288));
  const contextWarnThreshold = isLargeRam ? 16384 : 8192;

  const rawMaxTokens = settings?.liteRTMaxTokens;
  const maxTokens = boundedValue(rawMaxTokens, 4096, { min: 512, max: contextMax });
  const outsideRange = rawMaxTokens !== undefined && rawMaxTokens !== maxTokens;
  const warning = outsideRange
    ? SAVED_RANGE_NOTE
    : maxTokens > contextWarnThreshold
      ? 'High context uses significant RAM - may slow or crash on some devices'
      : null;

  return (
    <Card style={styles.section}>
      <Text style={styles.settingHelp}>Configure LiteRT model behavior.</Text>

      <SliderSetting
        testID="litert-temperature"
        label="Temperature"
        description="Higher = more creative, Lower = more focused"
        value={boundedValue(settings?.liteRTTemperature, 0.7, { min: 0, max: 2 })}
        min={0} max={2} step={0.05} decimals={2}
        onChange={(value) => updateSettings({ liteRTTemperature: value })}
      />

      <SliderSetting
        testID="litert-max-tokens"
        label="Max Tokens"
        description="Total token budget - input, history, and output combined (requires reload)"
        warning={warning}
        value={maxTokens}
        min={512} max={contextMax} step={512}
        formatValue={formatContextValue}
        onChange={(value) => updateSettings({ liteRTMaxTokens: value })}
      />

      <ShowGenerationDetailsToggle />

      <AdvancedToggle isExpanded={showAdvanced} onPress={() => setShowAdvanced(!showAdvanced)} testID="litert-text-advanced-toggle" />
      {showAdvanced && <LiteRTTextGenerationAdvanced />}
    </Card>
  );
};

// ─── Llama Settings ───────────────────────────────────────────────────────────

const LlamaTextSettings: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const { settings, updateSettings } = useAppStore();
  const modelMaxContext = useAppStore((s) => s.modelMaxContext);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const llmSliderMax = Math.max(512, modelMaxContext ?? 32768);

  const rawMaxTokens = settings?.maxTokens;
  const maxTokens = boundedValue(rawMaxTokens, 512, { min: 64, max: 8192 });
  const rawContextLength = settings?.contextLength;
  const contextLength = boundedValue(rawContextLength, 2048, { min: 512, max: llmSliderMax });
  const outsideRange = rawContextLength !== undefined && rawContextLength !== contextLength;
  const warning = outsideRange
    ? SAVED_RANGE_NOTE
    : contextLength > 8192
      ? 'High context uses significant RAM and may crash on some devices'
      : null;

  return (
    <Card style={styles.section}>
      <Text style={styles.settingHelp}>Configure LLM behavior for text responses.</Text>

      <SliderSetting
        testID="llama-temperature"
        label="Temperature"
        description="Higher = more creative, Lower = more focused"
        value={boundedValue(settings?.temperature, 0.7, { min: 0, max: 2 })}
        min={0} max={2} step={0.05} decimals={2}
        onChange={(value) => updateSettings({ temperature: value })}
      />

      <SliderSetting
        testID="llama-max-tokens"
        label="Max Tokens"
        description="Maximum response length"
        value={maxTokens}
        min={64} max={8192} step={64}
        formatValue={formatMaxTokens}
        onChange={(value) => updateSettings({ maxTokens: value })}
      />

      <SliderSetting
        testID="llama-context-length"
        label="Context Length"
        description="KV cache size - larger uses more RAM (requires reload)"
        warning={warning}
        value={contextLength}
        min={512} max={llmSliderMax} step={512}
        formatValue={formatContextValue}
        onChange={(value) => updateSettings({ contextLength: value })}
      />

      <ShowGenerationDetailsToggle />

      <AdvancedToggle isExpanded={showAdvanced} onPress={() => setShowAdvanced(!showAdvanced)} testID="text-advanced-toggle" />
      {showAdvanced && <TextGenerationAdvanced />}
    </Card>
  );
};

// ─── Dispatch ─────────────────────────────────────────────────────────────────

export const TextGenerationSection: React.FC = () => {
  const isLiteRT = useAppStore(selectIsLiteRT);
  return isLiteRT ? <LiteRTTextSettings /> : <LlamaTextSettings />;
};
