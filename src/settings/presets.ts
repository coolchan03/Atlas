/**
 * Interface presets (W01-04): Simple, Standard and Advanced control only interface noise: reply detail, thinking,
 * step planning and tool-list trimming. They never change tool availability, safe mode or permissions. Tools and
 * safety stay as the person set them in Tools. Pure, so the active preset and each patch are tested.
 */

export type SettingsPresetId = 'simple' | 'standard' | 'advanced';
export type ActivePresetId = SettingsPresetId | 'custom';

export interface SettingsPresetValues {
  showGenerationDetails: boolean;
  thinkingEnabled: boolean;
  workThroughSteps: boolean;
  trimTools: boolean;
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
    description: 'Quiet interface: clean replies with no reasoning detail, no step planner and no thinking. Every enabled tool stays listed directly. Tools and safety stay as you set them in Tools.',
    patch: { showGenerationDetails: false, thinkingEnabled: false, workThroughSteps: false, trimTools: false },
  },
  {
    id: 'standard',
    label: 'Standard',
    description: 'Balanced interface: clean replies, with the step planner and thinking available when you ask, and the tool list trimmed to what fits the message. Tools and safety stay as you set them in Tools.',
    patch: { showGenerationDetails: false, thinkingEnabled: false, workThroughSteps: false, trimTools: true },
  },
  {
    id: 'advanced',
    label: 'Advanced',
    description: 'Full control of the interface: show reasoning details, allow thinking and step planning, and offer every enabled tool. Tools and safety stay as you set them in Tools.',
    patch: { showGenerationDetails: true, thinkingEnabled: true, workThroughSteps: true, trimTools: false },
  },
];

/** The matching preset for these interface values, or "custom" when the person changed one of the fields by hand. */
export function presetFor(values: SettingsPresetValues): ActivePresetId {
  const match = SETTINGS_PRESETS.find((preset) =>
    Object.entries(preset.patch).every(([key, value]) => values[key as keyof SettingsPresetValues] === value));
  return match ? match.id : 'custom';
}

/** The current interface values of the preset fields, with the app defaults filled in for unset optional fields. */
export function presetValuesOf(input: Partial<SettingsPresetValues>): SettingsPresetValues {
  return {
    showGenerationDetails: input.showGenerationDetails === true,
    thinkingEnabled: input.thinkingEnabled === true,
    workThroughSteps: input.workThroughSteps === true,
    trimTools: input.trimTools !== false,
  };
}

export const presetById = (id: SettingsPresetId): SettingsPreset => SETTINGS_PRESETS.find((p) => p.id === id)!;
