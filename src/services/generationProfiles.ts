import { hasControlCharacter } from '../utils/controlCharacters';
import { logIgnored } from '../utils/logIgnored';
import type { ModelEngine } from '../types';
import type { useAppStore } from '../stores/appStore';
type Settings = ReturnType<typeof useAppStore.getState>['settings'];
export type TextProfileValues = Pick<Settings, 'temperature' | 'topP' | 'repeatPenalty' | 'maxTokens' | 'contextLength' | 'maxTokensMode' | 'contextMode' | 'thinkingEnabled' | 'thinkingLevel' | 'trimTools'>;
export type LiteProfileValues = Pick<Settings, 'liteRTTemperature' | 'liteRTTopP' | 'liteRTMaxTokens' | 'thinkingEnabled' | 'thinkingLevel' | 'trimTools'>;
type ModelIdentity = { id: string; engine: ModelEngine };
type ProfileData = { engine: 'llama'; values: TextProfileValues } | { engine: 'litert'; values: LiteProfileValues };
export type GenerationProfile = ProfileData & { id: string; name: string; modelId: string; createdAt: number; updatedAt: number };
const between = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const mode = (x: unknown): 'manual' | 'auto' => x === 'manual' ? 'manual' : 'auto';
const thinking = (s: Partial<Settings>) => ({
  thinkingEnabled: s.thinkingEnabled === true,
  thinkingLevel: s.thinkingLevel === 'low' || s.thinkingLevel === 'high' ? s.thinkingLevel : 'medium' as const,
  trimTools: s.trimTools !== false,
});
export function profileName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 60 || hasControlCharacter(name)) throw new Error('Enter a profile name of 1–60 characters.');
  return name;
}
function llamaValues(s: Partial<Settings>): TextProfileValues {
  const { temperature, topP, repeatPenalty, maxTokens, contextLength } = s;
  if (!between(temperature,0,2) || !between(topP,0,1) || !between(repeatPenalty,0.5,2) ||
      !between(maxTokens,16,8192) || !Number.isInteger(maxTokens) || !between(contextLength,256,262144) || !Number.isInteger(contextLength)) throw new Error('The current text settings are outside the supported profile ranges.');
  return { temperature, topP, repeatPenalty, maxTokens, contextLength, maxTokensMode:mode(s.maxTokensMode), contextMode:mode(s.contextMode), ...thinking(s) };
}
function liteValues(s: Partial<Settings>): LiteProfileValues {
  const { liteRTTemperature, liteRTTopP, liteRTMaxTokens } = s;
  if (!between(liteRTTemperature,0,2) || !between(liteRTTopP,0,1) || !between(liteRTMaxTokens,256,262144) || !Number.isInteger(liteRTMaxTokens)) throw new Error('The current LiteRT settings are outside the supported profile ranges.');
  return { liteRTTemperature, liteRTTopP, liteRTMaxTokens, ...thinking(s) };
}
function snapshot(model: ModelIdentity, settings: Partial<Settings>): ProfileData {
  if (model.engine === 'llama') return {engine:'llama', values:llamaValues(settings)};
  if (model.engine === 'litert') return {engine:'litert', values:liteValues(settings)};
  throw new Error('Unsupported text engine.');
}
export function captureProfile(input: { id: string; name: string; model: ModelIdentity; settings: Partial<Settings>; now: number; createdAt?: number }): GenerationProfile {
  if (!input.model.id || !input.id || !Number.isFinite(input.now)) throw new Error('A selected local model and valid profile identity are required.');
  return { id:input.id, name:profileName(input.name), modelId:input.model.id, ...snapshot(input.model,input.settings), createdAt:input.createdAt ?? input.now, updatedAt:input.now };
}
/** Saved data is untrusted. Discard invalid profiles without interpreting hardware settings or unknown keys. */
export function hydrateProfiles(raw: unknown): GenerationProfile[] {
  if (!Array.isArray(raw)) return [];
  const out: GenerationProfile[] = [];
  const ids = new Set<string>();
  for (const v of raw.slice(0,100)) {
    if (!v || typeof v.id !== 'string' || typeof v.modelId !== 'string' || typeof v.name !== 'string' || ids.has(v.id)) continue;
    if (!Number.isFinite(v.createdAt) || !Number.isFinite(v.updatedAt) || !v.values || typeof v.values !== 'object') continue;
    try {
      const p = captureProfile({id:v.id, name:v.name,model:{id:v.modelId,engine:v.engine},settings:v.values,createdAt:v.createdAt,now:v.updatedAt});
      ids.add(p.id); out.push(p);
    } catch (skippedError) { /* Do not apply malformed or obsolete settings. */ logIgnored('generationProfiles.ts line 52')(skippedError); }
  }
  return out;
}
/** Profiles deliberately exclude backend, threads, GPU layers, safety flags, remote credentials and file paths. */
export function settingsForProfile(profile: GenerationProfile, model: ModelIdentity, maximumContext?: number | null): Partial<Settings> {
  if (profile.modelId !== model.id || profile.engine !== model.engine) throw new Error('Select the local model that owns this profile first.');
  const data = snapshot(model,profile.values);
  if (data.engine === 'llama' && data.values.contextMode === 'manual' && maximumContext && data.values.contextLength > maximumContext) throw new Error('This profile asks for a context larger than the selected model supports.');
  return data.values;
}
