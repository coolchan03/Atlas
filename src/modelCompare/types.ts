/**
 * Manual two-model comparison (S3-03): types shared by the fixtures, checks, metrics, runner and screen.
 * A comparison is a manual check of two installed local models on this device. It never picks a model
 * for chat and never changes model selection or routing.
 */

export type CompareEngine = 'llama' | 'litert' | string;

/** The model facts a comparison needs. File paths are left out on purpose: reports must hold no paths or secrets. */
export interface CompareModel {
  id: string;
  name: string;
  fileName: string;
  fileSizeBytes: number;
  quantization: string;
  engine: CompareEngine;
}

export type FixtureCheck =
  | { kind: 'contains-any'; expected: string[] }
  | { kind: 'numeric'; expected: number }
  | { kind: 'json-fields'; fields: Record<string, string | number | boolean> }
  | { kind: 'tool-call'; tool: string; expectedExpression: string }
  | { kind: 'manual' };

export interface CompareFixture {
  id: string;
  title: string;
  prompt: string;
  maxTokens: number;
  check: FixtureCheck;
  /** Built-in fixtures come from this module; custom ones were typed by the person. */
  builtIn: boolean;
}

export type CheckStatus = 'pass' | 'fail' | 'manual' | 'error';

export interface CheckVerdict {
  status: CheckStatus;
  reason: string;
}

export interface MemoryFit {
  canLoad: boolean;
  severity: string;
  availableMemoryGB: number;
  requiredMemoryGB: number;
  message?: string;
}

export interface LoadOutcome {
  loadMs?: number;
  backend?: string;
}

export interface GenerateOutcome {
  text: string;
  /** Set by a runner that times the call; otherwise the engine times the promise. */
  wallMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  decodeMs?: number;
  firstTokenMs?: number;
  /** Native decode speed when the engine reports it. */
  tokensPerSecond?: number;
  speedEstimated?: boolean;
  peakMemoryMB?: number;
  backend?: string;
  stopped?: boolean;
}

/** The real adapter wraps the active model service and local engines; tests inject their own runner. */
export interface CompareRunner {
  checkMemory: (model: CompareModel) => Promise<MemoryFit | null>;
  load: (model: CompareModel) => Promise<LoadOutcome>;
  generate: (model: CompareModel, fixture: CompareFixture) => Promise<GenerateOutcome>;
  stop: (model: CompareModel | null) => Promise<void>;
  unload: () => Promise<void>;
  deviceInfo?: () => Promise<CompareDevice>;
}

export interface CompareDevice {
  platform: string;
  totalRamGB?: number;
}

export interface FixtureResult {
  fixtureId: string;
  fixtureTitle: string;
  prompt: string;
  text: string;
  check: CheckVerdict;
  wallMs: number;
  tokensPerSecond: number;
  speedEstimated: boolean;
  tokensEstimated: boolean;
  promptTokens?: number;
  completionTokens?: number;
  peakMemoryMB?: number;
  backend?: string;
  error?: string;
  errorCode?: string;
  stopped?: boolean;
}

export type CompatibilityLevel = 'compatible' | 'tight' | 'incompatible' | 'unknown' | 'cancelled';

export interface CompatibilityVerdict {
  level: CompatibilityLevel;
  label: string;
  reasons: string[];
}

export interface ModelCompareSummary {
  model: CompareModel;
  memory: MemoryFit | null;
  verdict: CompatibilityVerdict;
  loadMs?: number;
  backend?: string;
  error?: string;
  errorCode?: string;
  results: FixtureResult[];
  totalWallMs: number;
  passed: number;
  failed: number;
  manual: number;
  errors: number;
  averageTokensPerSecond: number;
  speedEstimated: boolean;
  ramEstimateGB: number;
  ramMeasuredMB?: number;
  cancelled: boolean;
}

export interface ComparisonReport {
  id: string;
  createdAt: string;
  device: CompareDevice;
  fixtures: CompareFixture[];
  models: [ModelCompareSummary, ModelCompareSummary];
  cancelled: boolean;
  notes: string[];
}
