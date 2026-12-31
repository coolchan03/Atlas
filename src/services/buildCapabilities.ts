/**
 * What this build of Atlas can do. The APK carries only the native libraries made for its CPU type (arm64-v8a, armeabi-v7a, x86_64 or x86), and
 * several features exist only as native code: the on-device AI engine, the NPU and GPU engines, image generation, the LiteRT engine, the voices.
 * Instead of assuming from the CPU type, the Android app lists the libraries it actually contains (DeviceMemoryModule constants, same contract on iOS) and
 * each feature below says which library it needs, so a feature that is not in this build is shown as missing, with the reason, wherever it is offered.
 * The rules are pure (tested); `buildCapabilities()` reads the app once.
 */
import { NativeModules } from 'react-native';
import { currentTarget, type BuildTarget } from '../platform/featureSupport';

export type BuildFeatureId =
  | 'localAi' | 'npu' | 'openclText' | 'imageGeneration' | 'liteRt' | 'neuralVoices' | 'whisper';

export interface BuildInfo { abi: string; nativeLibs: string[] }
export interface BuildFeature { id: BuildFeatureId; label: string; available: boolean; /** Why it is missing, and what to do (empty when available). */ missing: string; /** No version for this platform can have it: not offered here, only listed in Settings. */ elsewhere?: boolean; /** For those, the platforms that have it. */ on?: BuildTarget[] }
export interface BuildCapabilities { abi: string; abiName: string; /** True when the library list could not be read: nothing is marked missing, as before. */ unknown: boolean; features: BuildFeature[] }

const ABI_NAMES: Record<string, string> = { 'arm64-v8a': '64-bit ARM', 'armeabi-v7a': '32-bit ARM', x86_64: '64-bit x86 (emulators)', x86: '32-bit x86 (emulators)', arm64: '64-bit ARM', wasm32: 'web browsers', windows: 'Windows desktop' };
const abiName = (abi: string): string => ABI_NAMES[abi] ?? abi;

interface Rule { id: BuildFeatureId; label: string; needs: (libs: string[]) => boolean; why: string; /** Platforms that can ever have it (all when absent). */ on?: BuildTarget[] }
const has = (libs: string[], re: RegExp): boolean => libs.some((l) => re.test(l));

const RULES: Rule[] = [
  { id: 'localAi', label: 'On-device AI models', needs: (l) => has(l, /^librnllama/), why: 'The on-device AI engine is not built into this version, so models cannot run on this phone. Connect a remote server, or install the 64-bit ARM version of Atlantis.' },
  { id: 'npu', label: 'NPU acceleration (Snapdragon)', on: ['android'], needs: (l) => has(l, /^librnllama.*hexagon/), why: 'NPU acceleration is only built into the 64-bit ARM version of Atlantis.' },
  { id: 'openclText', label: 'OpenCL GPU acceleration', on: ['android'], needs: (l) => has(l, /^librnllama.*opencl/), why: 'OpenCL GPU acceleration is only built into the 64-bit ARM version of Atlantis.' },
  { id: 'imageGeneration', label: 'Image generation', on: ['android', 'windows'], needs: (l) => l.includes('libatlas_sdcli.so') || l.includes('libatlas_sdcli_opencl.so') || l.includes('libstable_diffusion_core.so'), why: 'Image generation is only built into the 64-bit ARM version of Atlantis.' },
  { id: 'liteRt', label: 'LiteRT models', on: ['android'], needs: (l) => has(l, /^liblitertlm/), why: 'The LiteRT engine is not built into this version of Atlantis.' },
  { id: 'neuralVoices', label: 'Natural voices', needs: (l) => has(l, /^libsherpa-onnx|^libonnxruntime/), why: 'The natural-voice engine is not built into this version of Atlantis. The phone\'s own voice is used instead.' },
  { id: 'whisper', label: 'Offline transcription (Whisper)', needs: (l) => has(l, /^librnwhisper/), why: 'Offline transcription is not built into this version of Atlantis. The phone\'s own speech recognizer is used where it has one.' },
];

const PLATFORM_NAMES: Record<BuildTarget, string> = { android: 'Android', windows: 'Windows', web: 'web' };
const onlyIn = (targets: BuildTarget[]): string => `Only in the ${targets.map((t) => PLATFORM_NAMES[t]).join(' and ')} app${targets.length > 1 ? 's' : ''}.`;

function feature(r: Rule, libs: string[] | null, target: BuildTarget): BuildFeature {
  if (r.on && !r.on.includes(target)) return { id: r.id, label: r.label, available: false, missing: onlyIn(r.on), elsewhere: true, on: r.on };
  const available = libs ? r.needs(libs) : true;
  const why = target === 'windows' ? `${r.label} is not included in this Windows build.` : r.why;
  return { id: r.id, label: r.label, available, missing: available ? '' : why };
}

/** The features of a build, from its platform, CPU type and the native libraries it contains. An unreadable list marks only what the platform can never have. */
export function capabilitiesFor(info: BuildInfo | null, target: BuildTarget = 'android'): BuildCapabilities {
  const libs = info && Array.isArray(info.nativeLibs) && info.nativeLibs.length > 0 ? info.nativeLibs : null;
  const abi = info?.abi ?? 'unknown';
  return { abi, abiName: abiName(abi), unknown: !libs, features: RULES.map((r) => feature(r, libs, target)) };
}

let cached: BuildCapabilities | null = null;

/** Windows runs the web build, whose engines are fixed; only image generation depends on what the installer bundled. */
function windowsInfo(): BuildInfo {
  const image = (globalThis as unknown as { atlasHost?: { image?: { available?: boolean } } }).atlasHost?.image?.available;
  return { abi: 'windows', nativeLibs: ['librnllama_wasm.so', 'libsherpa-onnx_wasm.so', 'librnwhisper_wasm.so', ...(image ? ['libatlas_sdcli.so'] : [])] };
}

/** This build's capabilities (read once). iOS builds, and an Android build that cannot list its libraries, mark nothing missing. */
export function buildCapabilities(): BuildCapabilities {
  if (cached) return cached;
  const target = currentTarget();
  let info: BuildInfo | null = null;
  try { info = target === 'windows' ? windowsInfo() : (NativeModules.DeviceMemoryModule?.buildInfo as BuildInfo | undefined) ?? null; } catch { info = null; }
  cached = capabilitiesFor(info, target);
  return cached;
}

/** One feature of this build. */
export function buildFeature(id: BuildFeatureId): BuildFeature {
  return buildCapabilities().features.find((f) => f.id === id) as BuildFeature;
}

/** For tests: forget what was read. */
export function resetBuildCapabilities(): void { cached = null; }
