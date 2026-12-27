/** A short label and count of the voices on this device, for the Home and Chat model summaries. */
import { useAtlasVoiceStore } from './store';
import { useCloneReferences } from './cloneStore';
import { useVoiceProfiles } from './profiles';
import { findNeuralVoice, useNeuralVoices } from './neural';

export interface VoiceSummaryInput {
  neuralVoice: string;
  neuralReferenceId: string;
  readVoiceId: string;
  installed: Record<string, number>;
  references: Array<{ id: string; name: string }>;
  profiles: Array<{ id: string; name: string; referenceId?: string }>;
}

/** The phone voice is always there; add each installed natural voice and each cloned voice. */
export function summarizeVoices(input: VoiceSummaryInput): { label: string; count: number } {
  const count = 1 + Object.keys(input.installed).length + input.references.length;
  if (input.neuralReferenceId) {
    const clone = input.references.find((r) => r.id === input.neuralReferenceId);
    if (clone) return { label: `${clone.name} (cloned)`, count };
  }
  if (input.neuralVoice) {
    const voice = findNeuralVoice(input.neuralVoice);
    return { label: voice?.name ?? input.neuralVoice, count };
  }
  if (input.readVoiceId) {
    const profile = input.profiles.find((p) => p.id === input.readVoiceId);
    if (profile) return { label: profile.name, count };
  }
  return { label: 'Phone voice', count };
}

/** Live summary for screens: updates when the voice, cloned voices or installed voices change. */
export function useVoiceSummary(): { label: string; count: number } {
  const neuralVoice = useAtlasVoiceStore((s) => s.neuralVoice);
  const neuralReferenceId = useAtlasVoiceStore((s) => s.neuralReferenceId);
  const readVoiceId = useAtlasVoiceStore((s) => s.readVoiceId);
  const installed = useNeuralVoices((s) => s.installed);
  const references = useCloneReferences((s) => s.references);
  const profiles = useVoiceProfiles((s) => s.profiles);
  return summarizeVoices({ neuralVoice, neuralReferenceId, readVoiceId, installed, references, profiles });
}
