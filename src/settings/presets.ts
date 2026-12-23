/**
 * Settings presets (audit H28): Simple, Standard and Advanced presets for the controls that add the most noise
 * (reply detail, thinking, step planning, tool trimming and safe mode). They only touch those five fields, so
 * models, data, privacy and appearance are never changed by a preset. Pure, so the active preset and each patch are
 * tested.
 */

export type SettingsPresetId = 'simple' | 'standard' | 'advanced';
export type ActivePresetId = SettingsPresetId | 'custom';

export interface SettingsPresetValues {
  showGenerationDetails: boolean;
  thinkingEnabled: boolean;
  workThroughSteps: boolean;
  trimTools: boolean;
  safeMode: boolean;
}

export interface SettingsPreset {
  id: SettingsPresetId;
  label: string;
  description: string;
  patch: SettingsPresetValues;
}

export const SETTINGS_PRESETS: SettingsPreset[] = [
  {
    id: 'simple',
    label: 'Simple',
    description: 'Clean replies with tools off until you turn them on: no reasoning detail, no step planner, no thinking.',
    patch: { showGenerationDetails: false, thinkingEnabled: false, workThroughSteps: false, trimTools: true, safeMode: true },
  },
  {
    id: 'standard',
    label: 'Standard',
    description: 'The default balance: clean replies, step planner and thinking available when you ask, tools trimmed and on.',
    patch: { showGenerationDetails: false, thinkingEnabled: false, workThroughSteps: false, trimTools: true, safeMode: false },
  },
  {
    id: 'advanced',
    label: 'Advanced',
    description: 'Full control: show reasoning details, allow thinking and step planning, and offer every enabled tool.',
    patch: { showGenerationDetails: true, thinkingEnabled: true, workThroughSteps: true, trimTools: false, safeMode: false },
  },
];

/** The matching preset for these values, or "custom" when the person changed one of the fields by hand. */
export function presetFor(values: SettingsPresetValues): ActivePresetId {
  const match = SETTINGS_PRESETS.find((preset) =>
    Object.entries(preset.patch).every(([key, value]) => values[key as keyof SettingsPresetValues] === value));
  return match ? match.id : 'custom';
}

/** The current values of the five preset fields, with the app defaults filled in for unset optional fields. */
export function presetValuesOf(input: Partial<SettingsPresetValues>): SettingsPresetValues {
  return {
    showGenerationDetails: input.showGenerationDetails === true,
    thinkingEnabled: input.thinkingEnabled === true,
    workThroughSteps: input.workThroughSteps === true,
    trimTools: input.trimTools !== false,
    safeMode: input.safeMode === true,
  };
}

export const presetById = (id: SettingsPresetId): SettingsPreset => SETTINGS_PRESETS.find((p) => p.id === id)!;
