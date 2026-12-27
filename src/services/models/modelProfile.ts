/**
 * Resolves a local model's tool tier from the best evidence available.
 * Order: explicit user override, GGUF metadata, measured profile, name or file name, file size, then standard.
 * A model name or file name is only a guess. GGUF metadata is authoritative. The tier only limits how many
 * tool descriptions are offered; it never grants permission to run a tool.
 */
export type ModelTier = 'tiny' | 'small' | 'standard';

export type ModelTierSource =
  | 'override'
  | 'gguf-metadata'
  | 'measured-profile'
  | 'name-or-filename'
  | 'file-size'
  | 'default'
  | 'remote';

/** Normalized facts from a GGUF header or llama.rn model.metadata. Parameter counts are raw counts, not billions. */
export interface GgufModelMetadata {
  architecture?: string;
  totalParameters?: number;
  activeParameters?: number;
  activeParametersApproximate?: boolean;
  quantization?: string;
  contextLength?: number;
  tokenizer?: string;
  chatTemplate?: string;
  supportsTools?: boolean;
  supportsThinking?: boolean;
  vision?: boolean;
  family?: string;
}

export type ModelMetadataInput = GgufModelMetadata | Record<string, unknown>;

/** A profile measured on this device, such as a speed or tool-call probe. */
export interface MeasuredModelProfile {
  tier?: ModelTier;
  /** Raw parameter count, or a count written like "7B". */
  parameterCount?: number | string;
  source?: string;
  toolReliability?: 'reliable' | 'limited' | 'unsupported';
  toolCalling?: boolean;
  measuredAt?: string;
}

export interface ModelProfileInput {
  id?: string;
  name?: string;
  fileName?: string;
  filePath?: string;
  fileSize?: number;
  metadata?: ModelMetadataInput | null;
  modelMetadata?: ModelMetadataInput | null;
  gguf?: ModelMetadataInput | null;
  measuredProfile?: MeasuredModelProfile | null;
  measured?: MeasuredModelProfile | null;
  tierOverride?: ModelTier | null;
}

export interface ModelTierResolution {
  tier: ModelTier;
  source: ModelTierSource;
  parameterCount?: number;
  activeParameterCount?: number;
  parameterBillions?: number;
  activeParameterBillions?: number;
  metadata?: GgufModelMetadata;
  measured?: MeasuredModelProfile;
  supportsTools?: boolean;
  warnings: string[];
  overrideWarning?: string;
  matchedFrom?: 'name' | 'id' | 'fileName' | 'filePath';
}

const TIERS: readonly ModelTier[] = ['tiny', 'small', 'standard'];
const isTier = (value: unknown): value is ModelTier => typeof value === 'string' && TIERS.includes(value as ModelTier);

const FILE_TYPES: Record<number, string> = {
  0: 'F32', 1: 'F16', 2: 'Q4_0', 3: 'Q4_1', 7: 'Q8_0', 8: 'Q5_0', 9: 'Q5_1', 10: 'Q2_K',
  11: 'Q3_K_S', 12: 'Q3_K_M', 13: 'Q3_K_L', 14: 'Q4_K_S', 15: 'Q4_K_M', 16: 'Q5_K_S',
  17: 'Q5_K_M', 18: 'Q6_K', 19: 'IQ2_XXS', 20: 'IQ2_XS', 21: 'IQ3_XXS', 22: 'IQ1_S',
  23: 'IQ4_NL', 24: 'IQ3_S', 25: 'IQ2_S', 26: 'IQ4_XS', 27: 'IQ1_M',
};

const BILLION = 1_000_000_000;

/** Tiny below 1B, small from 1B through 2B, standard above 2B. */
export function tierForBillions(billions: number): ModelTier {
  if (billions < 1) return 'tiny';
  if (billions <= 2) return 'small';
  return 'standard';
}

function finitePositive(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Accepts a raw count (1.5e9) or shorthand ("1.5B", "360M", or 1.5 meaning billions). */
export function normalizeParameterCount(value: unknown): number | undefined {
  if (typeof value === 'string') {
    const short = /^\s*(\d+(?:\.\d+)?)\s*([bm])\s*$/i.exec(value);
    if (short) {
      const amount = Number(short[1]);
      return Number.isFinite(amount) && amount > 0 ? Math.round(amount * (short[2].toLowerCase() === 'm' ? 1_000_000 : BILLION)) : undefined;
    }
  }
  const n = finitePositive(value);
  if (n === undefined) return undefined;
  return n < 100_000 ? Math.round(n * BILLION) : Math.round(n);
}

function boolValue(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1) return true;
  if (value === 'false' || value === 0) return false;
  return undefined;
}

function textValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function firstRaw(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) if (record[key] !== undefined) return record[key];
  return undefined;
}

function quantizationFrom(record: Record<string, unknown>, arch?: string): string | undefined {
  const named = textValue(firstRaw(record, ['quantization', 'general.quantization', 'general.file_type_label', arch ? `${arch}.quantization` : '']));
  if (named) return named;
  const fileType = finitePositive(firstRaw(record, ['general.file_type', 'file_type']));
  return fileType !== undefined && FILE_TYPES[fileType] ? FILE_TYPES[fileType] : undefined;
}

function templateTools(template: string | undefined, record: Record<string, unknown>): boolean | undefined {
  const explicit = boolValue(firstRaw(record, ['supportsTools', 'supports_tools', 'general.supports_tools']));
  if (explicit !== undefined) return explicit;
  const caps = record.chat_template_caps;
  if (caps && typeof caps === 'object') {
    const fromCaps = boolValue((caps as Record<string, unknown>).supports_tools);
    if (fromCaps !== undefined) return fromCaps;
  }
  if (!template) return undefined;
  return /\btools?\b|tool_call|tool_calls|function_call/i.test(template) ? true : undefined;
}

function templateThinking(template: string | undefined, record: Record<string, unknown>): boolean | undefined {
  const explicit = boolValue(firstRaw(record, ['supportsThinking', 'supports_thinking']));
  if (explicit !== undefined) return explicit;
  if (!template) return undefined;
  return /\bthink\b|enable_thinking|reasoning/i.test(template) ? true : undefined;
}

function metadataArchitecture(raw: Record<string, unknown>): string | undefined {
  return textValue(raw['general.architecture']) ?? textValue(raw.architecture) ?? textValue(raw.arch)?.toLowerCase();
}

interface ParameterCounts { total?: number; active?: number; approximate?: boolean }

function metadataParameterCounts(raw: Record<string, unknown>, arch?: string): ParameterCounts {
  const experts = finitePositive(firstRaw(raw, [arch ? `${arch}.expert_count` : '', 'expert_count'])) ?? finitePositive(raw.expertCount);
  const used = finitePositive(firstRaw(raw, [arch ? `${arch}.expert_used_count` : '', 'expert_used_count'])) ?? finitePositive(raw.expertUsedCount);
  const total = normalizeParameterCount(
    firstRaw(raw, ['totalParameters', 'total_params', 'parameterCount', 'parameter_count'])
    ?? firstRaw(raw, ['general.parameter_count', arch ? `${arch}.parameter_count` : '', 'llama.n_params', 'n_params']),
  );
  const explicit = normalizeParameterCount(
    firstRaw(raw, ['activeParameters', 'active_params', 'active_parameter_count'])
    ?? firstRaw(raw, ['general.active_parameters', arch ? `${arch}.active_parameters` : '']),
  );
  if (explicit) return { total, active: explicit, approximate: false };
  if (!total || !experts || !used || used >= experts) return { total, active: undefined, approximate: false };
  return { total, active: Math.round((total * used) / experts), approximate: true };
}

/** Normalizes a flat GGUF key/value map (llama.rn model.metadata) or an already grouped metadata object. */
export function normalizeGgufMetadata(input: ModelMetadataInput | null | undefined): GgufModelMetadata | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const grouped = input as GgufModelMetadata;
  const arch = metadataArchitecture(raw);
  const template = grouped.chatTemplate ?? textValue(firstRaw(raw, ['tokenizer.chat_template', 'chat_template']));
  const counts = metadataParameterCounts(raw, arch);
  const fileType = finitePositive(raw['general.file_type']);
  const metadata: GgufModelMetadata = {
    architecture: arch,
    totalParameters: counts.total,
    activeParameters: counts.active,
    activeParametersApproximate: counts.active ? !!counts.approximate : grouped.activeParametersApproximate,
    quantization: quantizationFrom(raw, arch) ?? (fileType ? FILE_TYPES[fileType] : undefined),
    contextLength: finitePositive(firstRaw(raw, ['contextLength', 'context_length', arch ? `${arch}.context_length` : '', 'n_ctx_train'])),
    tokenizer: grouped.tokenizer ?? textValue(firstRaw(raw, ['tokenizer.ggml.model', 'tokenizer'])),
    chatTemplate: template,
    supportsTools: templateTools(template, raw),
    supportsThinking: templateThinking(template, raw),
    vision: boolValue(firstRaw(raw, ['vision', 'clip.has_vision_encoder'])) ?? grouped.vision,
    family: grouped.family ?? textValue(raw['general.family']) ?? arch,
  };
  return Object.values(metadata).some((value) => value !== undefined) ? metadata : null;
}

function metadataFromModel(model: ModelProfileInput): GgufModelMetadata | null {
  for (const candidate of [model.metadata, model.modelMetadata, model.gguf]) {
    const normalized = normalizeGgufMetadata(candidate);
    if (normalized) return normalized;
  }
  return null;
}

function measuredFromModel(model: ModelProfileInput): MeasuredModelProfile | null {
  const value = model.measuredProfile ?? model.measured;
  return value && typeof value === 'object' ? value : null;
}

interface NameGuess {
  total: number;
  active?: number;
  from: 'name' | 'id' | 'fileName' | 'filePath';
}

/** Reads a parameter count in billions from one piece of text. Active MoE counts after "A" are recorded, not used as the total. */
export function parameterBillionsFromText(text: string | undefined): { total: number | null; active?: number } {
  if (!text) return { total: null };
  const activeMatch = /(?:^|[^a-z0-9])a(\d+(?:\.\d+)?)b(?![a-z])/i.exec(text);
  const active = activeMatch ? Number(activeMatch[1]) : undefined;
  let total: number | null = null;
  const pattern = /(?:^|[^a-z0-9])(\d+(?:\.\d+)?)\s*([bm])(?![a-z])/gi;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const amount = Number(match[1]);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const billions = match[2].toLowerCase() === 'm' ? amount / 1000 : amount;
    if (total === null) total = billions;
  }
  if (total === null) {
    const effective = /(?:^|[^a-z0-9])e(\d+(?:\.\d+)?)b(?![a-z])/i.exec(text);
    if (effective) {
      const amount = Number(effective[1]);
      if (Number.isFinite(amount) && amount > 0) total = amount;
    }
  }
  return { total, active: active && Number.isFinite(active) && active > 0 ? active : undefined };
}

function guessFromName(model: ModelProfileInput): NameGuess | null {
  const candidates: Array<[NameGuess['from'], string | undefined]> = [
    ['name', model.name], ['id', model.id], ['fileName', model.fileName], ['filePath', model.filePath],
  ];
  for (const [from, text] of candidates) {
    const parsed = parameterBillionsFromText(text);
    if (parsed.total !== null) return { total: parsed.total, active: parsed.active, from };
  }
  return null;
}

function guessFromFileSize(model: ModelProfileInput): ModelTier | null {
  const size = model.fileSize;
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) return null;
  if (size <= 850_000_000) return 'tiny';
  if (size <= 2_400_000_000) return 'small';
  return 'standard';
}

export function modelProfileKey(model: ModelProfileInput | null | undefined): string | null {
  if (!model) return null;
  const key = model.id || model.filePath || model.fileName || model.name;
  return typeof key === 'string' && key.trim() ? key.trim() : null;
}

const sessionOverrides = new Map<string, ModelTier>();

/** Sets a session override that modelTierFor reads for this model. A null tier removes it. */
export function setSessionModelTierOverride(key: string, tier: ModelTier | null): void {
  if (tier === null) sessionOverrides.delete(key);
  else sessionOverrides.set(key, tier);
}

export function getSessionModelTierOverride(key: string): ModelTier | null {
  return sessionOverrides.get(key) ?? null;
}

/** Test helper: clears every in-memory override. */
export const _resetSessionModelTierOverrides = (): void => { sessionOverrides.clear(); };

function metadataResolution(metadata: GgufModelMetadata): { tier: ModelTier; billions: number } | null {
  const rawCount = metadata.totalParameters ?? metadata.activeParameters;
  if (!rawCount) return null;
  const billions = rawCount / BILLION;
  return { tier: tierForBillions(billions), billions };
}

function measuredResolution(measured: MeasuredModelProfile | null): { tier: ModelTier; count?: number } | null {
  if (!measured) return null;
  if (isTier(measured.tier)) return { tier: measured.tier, count: normalizeParameterCount(measured.parameterCount) };
  const count = normalizeParameterCount(measured.parameterCount);
  return count ? { tier: tierForBillions(count / BILLION), count } : null;
}

interface TierChoice { tier: ModelTier; source: ModelTierSource; warning?: string }

function applyTier(base: ModelTierResolution, choice: TierChoice): ModelTierResolution {
  base.tier = choice.tier;
  base.source = choice.source;
  if (choice.warning) base.warnings.push(choice.warning);
  return base;
}

function detectedBase(model: ModelProfileInput, warnings: string[]): { base: ModelTierResolution; nameTier: ModelTier | null; metadataTier: { tier: ModelTier } | null } {
  const metadata = metadataFromModel(model) ?? undefined;
  const measured = measuredFromModel(model) ?? undefined;
  const nameGuess = guessFromName(model);
  const metaCount = metadata?.totalParameters ?? metadata?.activeParameters;
  const base: ModelTierResolution = {
    tier: 'standard', source: 'default', warnings,
    parameterCount: metaCount,
    activeParameterCount: metadata?.activeParameters,
    parameterBillions: metaCount ? metaCount / BILLION : nameGuess?.total,
    activeParameterBillions: metadata?.activeParameters ? metadata.activeParameters / BILLION : nameGuess?.active,
    metadata, measured, supportsTools: metadata?.supportsTools ?? measured?.toolCalling, matchedFrom: nameGuess?.from,
  };
  return {
    base,
    nameTier: nameGuess ? tierForBillions(nameGuess.total) : null,
    metadataTier: metadata ? metadataResolution(metadata) : null,
  };
}

function detectedProfile(model: ModelProfileInput): ModelTierResolution {
  const warnings: string[] = [];
  const { base, nameTier, metadataTier } = detectedBase(model, warnings);
  if (metadataTier) {
    const mismatch = nameTier && nameTier !== metadataTier.tier
      ? `The model name or file name suggests ${nameTier}, but the GGUF metadata says ${metadataTier.tier}. Atlantis used the GGUF metadata.`
      : undefined;
    return applyTier(base, { tier: metadataTier.tier, source: 'gguf-metadata', warning: mismatch });
  }
  const metadata = base.metadata;
  if (metadata && !metadata.totalParameters && !metadata.activeParameters) {
    warnings.push('The GGUF metadata has no parameter count, so the automatic tier may be less accurate.');
  }
  const measuredTier = measuredResolution(base.measured ?? null);
  if (measuredTier) {
    if (measuredTier.count) {
      base.parameterCount = measuredTier.count;
      base.parameterBillions = measuredTier.count / BILLION;
    }
    return applyTier(base, { tier: measuredTier.tier, source: 'measured-profile' });
  }
  if (nameTier) return applyTier(base, { tier: nameTier, source: 'name-or-filename', warning: 'The tier is estimated from the model name or file name. Set an override if this is wrong.' });
  const sizeTier = guessFromFileSize(model);
  if (sizeTier) return applyTier(base, { tier: sizeTier, source: 'file-size', warning: 'The tier is estimated from file size only. This can be wrong for compressed or mixture-of-experts models.' });
  return applyTier(base, { tier: 'standard', source: 'default' });
}

export interface ResolveModelProfileOptions {
  remote?: boolean;
  override?: ModelTier | null;
}

/**
 * Resolves the tool tier and keeps the evidence, warnings and any user override. Pure apart from session overrides.
 * Remote models use the same evidence as local ones (override, metadata, measured profile, name, file size).
 * Only a remote model with no usable evidence keeps the full standard budget, and it carries a warning.
 */
export function resolveModelProfile(model: ModelProfileInput | null | undefined, options: ResolveModelProfileOptions = {}): ModelTierResolution {
  if (!model) {
    return options.remote
      ? { tier: 'standard', source: 'remote', warnings: ['No model details were found for this remote model, so the full tool list is offered. Set an override if it is a small model.'] }
      : { tier: 'standard', source: 'default', warnings: [] };
  }
  const detected = detectedProfile(model);
  const key = modelProfileKey(model);
  const override = options.override ?? (isTier(model.tierOverride) ? model.tierOverride : null) ?? (key ? getSessionModelTierOverride(key) : null);
  if (override) {
    const overrideWarning = `Manual tier override: ${override}. The automatic estimate was ${detected.tier}.`;
    return { ...detected, tier: override, source: 'override', overrideWarning, warnings: [...detected.warnings, overrideWarning] };
  }
  if (options.remote && detected.source === 'default') {
    return {
      ...detected,
      tier: 'standard',
      source: 'remote',
      warnings: [...detected.warnings, 'No size information was found for this remote model, so the full tool list is offered. Set an override if it is a small model.'],
    };
  }
  return detected;
}
