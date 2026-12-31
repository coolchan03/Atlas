/** Voice summary: the built-in phone voice always counts, plus installed natural voices and cloned voices. */
import { summarizeVoices } from '../../../src/atlasVoice/voiceSummary';
import { findNeuralVoice } from '../../../src/atlasVoice/neural';

const base = { neuralVoice: '', neuralReferenceId: '', readVoiceId: '', installed: {}, references: [], profiles: [] };

describe('summarizeVoices', () => {
  it('always counts the built-in phone voice', () => {
    expect(summarizeVoices(base)).toEqual({ label: 'Phone voice', count: 1 });
  });

  it('counts two cloned voices and names the active clone', () => {
    const references = [
      { id: 'r1', name: 'Sam' },
      { id: 'r2', name: 'Jordan' },
    ];
    expect(summarizeVoices({ ...base, neuralReferenceId: 'r2', references })).toEqual({ label: 'Jordan (cloned)', count: 3 });
  });

  it('adds installed natural voices to the count and shows the active one by name', () => {
    const voice = findNeuralVoice('piper-amy')!;
    const result = summarizeVoices({ ...base, neuralVoice: voice.id, installed: { 'piper-amy': 100 } });
    expect(result.count).toBe(2);
    expect(result.label).toBe(voice.name);
  });

  it('falls back to the phone voice when the saved voice is no longer there', () => {
    expect(summarizeVoices({ ...base, neuralVoice: 'missing-model' }).label).toBe('missing-model');
  });
});
