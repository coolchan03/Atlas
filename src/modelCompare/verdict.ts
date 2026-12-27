/**
 * Compatibility verdicts from what was actually checked: the memory pre-check, the load result and each
 * fixture run. A model is never called compatible from its file name, size alone or a guess about its
 * architecture. Pure except for the shared error classifier and redactor.
 */
import { classifyModelError } from '../services/modelHealth';
import { redactForSharing } from '../utils/explainError';
import type { CompatibilityVerdict, CompareModel, FixtureResult, MemoryFit } from './types';

export const SUPPORTED_COMPARE_ENGINES = ['llama', 'litert'];
export const DEVICE_ONLY_NOTE = 'These results are for this device and this session only. Speed changes with heat, memory pressure and other apps. They do not pick a model or change chat routing.';

const BACKEND_ERROR = /backend.*(not|unavailable|unsupported|missing|failed)|no .*backend|opencl.*(not|fail|unavailable|unsupported)|vulkan.*(fail|unavailable|unsupported|not)|npu.*(not|unavailable|unsupported)|htp.*(unavailable|unsupported|not)|gpu.*(not supported|unavailable)/i;

export function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  const message = (error as { message?: unknown } | null)?.message;
  if (typeof message === 'string') return message;
  if (error == null) return '';
  try { return JSON.stringify(error); } catch { return String(error); }
}

/** Typed, redacted error line for a report. Never includes chat text or credentials. */
export function describeRunError(error: unknown): { message: string; code: string } {
  const code = classifyModelError(error);
  const raw = errorMessageOf(error) || 'The model call failed.';
  const message = redactForSharing(raw).replace(/\s+/g, ' ').trim().slice(0, 300);
  return { message: message || 'The model call failed.', code };
}

export function backendUnavailableMessage(text: string | undefined): boolean {
  return !!text && BACKEND_ERROR.test(text);
}

function reasonForCode(code: string, text: string): string {
  if (BACKEND_ERROR.test(text)) return 'A required backend (GPU, NPU or other accelerator) is not available for this model on this device.';
  switch (code) {
    case 'out_of_memory': return 'The device ran out of memory. Close other apps or try a smaller, more compressed model.';
    case 'unsupported_format': case 'missing_tensor': return 'The model architecture or file format is not supported by this build.';
    case 'timeout': return 'The model took too long and timed out on this device.';
    case 'jni_error': case 'native_crash': return 'The native engine failed or crashed on this device.';
    case 'template_error': return 'The model chat template could not be applied.';
    case 'context_overflow': return 'The test prompt did not fit in the model context.';
    case 'cancelled': return 'The run was stopped before it finished.';
    case 'empty_output': return 'The model returned no text.';
    default: return 'The model failed on this device.';
  }
}

export interface VerdictInput {
  model: CompareModel;
  memory: MemoryFit | null;
  loaded: boolean;
  loadError?: string;
  errorCode?: string;
  results: readonly FixtureResult[];
  cancelled: boolean;
}

function memoryReasons(memory: MemoryFit | null): { reasons: string[]; blocked: boolean; tight: boolean } {
  if (!memory) return { reasons: [], blocked: false, tight: false };
  const need = memory.requiredMemoryGB.toFixed(1);
  const usable = memory.availableMemoryGB.toFixed(1);
  if (!memory.canLoad || memory.severity === 'blocked' || memory.severity === 'critical') {
    return { reasons: [`Too big for this device: needs about ${need} GB, but only ${usable} GB usable now.`], blocked: true, tight: false };
  }
  if (memory.severity === 'warning') {
    return { reasons: [`Fits tightly: needs about ${need} GB, and ${usable} GB usable now. Other apps may close.`], blocked: false, tight: true };
  }
  return { reasons: [], blocked: false, tight: false };
}

function errorReasons(input: VerdictInput): string[] {
  const reasons: string[] = [];
  if (input.loadError) {
    const code = input.errorCode ?? classifyModelError(input.loadError);
    reasons.push(reasonForCode(code, input.loadError));
  }
  for (const result of input.results) {
    if (!result.error) continue;
    const code = result.errorCode ?? classifyModelError(result.error);
    const line = reasonForCode(code, result.error);
    if (!reasons.includes(line)) reasons.push(line);
  }
  return reasons;
}

/** Builds the plain compatibility verdict shown beside each model. Pure. */
export function assessCompatibility(input: VerdictInput): CompatibilityVerdict {
  const engine = String(input.model.engine || '');
  if (!SUPPORTED_COMPARE_ENGINES.includes(engine)) {
    return { level: 'incompatible', label: 'Not compatible on this device', reasons: [`This build compares GGUF (llama) and LiteRT text models. The engine "${engine || 'unknown'}" is not supported.`] };
  }
  const mem = memoryReasons(input.memory);
  if (mem.blocked) return { level: 'incompatible', label: 'Not compatible on this device', reasons: mem.reasons };
  const runErrors = errorReasons(input);
  const nonCancelErrors = runErrors.filter((reason) => !/stopped before/i.test(reason));
  if (nonCancelErrors.length) {
    return { level: 'incompatible', label: 'Not compatible on this device', reasons: [...mem.reasons, ...nonCancelErrors] };
  }
  if (input.cancelled) {
    return { level: 'cancelled', label: 'Stopped before finishing', reasons: ['The comparison was stopped. The partial results above are not a full check.'] };
  }
  if (!input.loaded) {
    return { level: 'unknown', label: 'Not checked yet', reasons: ['Run the comparison to check this model on this device.'] };
  }
  if (mem.tight) return { level: 'tight', label: 'Compatible, but tight on memory', reasons: mem.reasons };
  if (!input.results.length) {
    return { level: 'unknown', label: 'Not checked yet', reasons: ['The model loaded but no test prompt finished.'] };
  }
  return { level: 'compatible', label: 'Compatible on this device', reasons: [] };
}
