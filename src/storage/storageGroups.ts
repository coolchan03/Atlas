import { logIgnored } from '../utils/logIgnored';
/**
 * One list of everything Atlas keeps on the phone, for the Storage screen. Each kind of thing (models, voices,
 * voice samples, maps, recordings) answers for itself through the service that owns it, so the screen never knows
 * where any of it lives. Adding a new kind of stored thing means adding one entry here.
 */
/** redownloadable = can be downloaded again; personal = made by the person and never offered in quick cleanup. */
export type StorageCategory = 'redownloadable' | 'personal';

export interface StorageItem {
  id: string;
  name: string;
  bytes: number;
  detail?: string;
  /** What stops working if this is deleted, shown before the person confirms. */
  warning?: string;
  /** How Free up space treats it: only redownloadable items can be offered there, and never preselected. */
  category: StorageCategory;
  /** True while the item is selected, loaded or used by a profile, so Free up space leaves it out. */
  inUse?: boolean;
  remove: () => Promise<void>;
}
export interface StorageGroup { id: string; title: string; items: StorageItem[] }

type Provider = () => Promise<StorageGroup>;

const textModels: Provider = async () => {
  const { useAppStore } = require('../stores/appStore');
  const { modelManager } = require('../services');
  const state = useAppStore.getState();
  const models: Array<{ id: string; name: string; fileSize?: number; mmProjFileSize?: number; quantization?: string }> = state.downloadedModels;
  return { id: 'models', title: 'Language models', items: models.map((m) => ({
    id: m.id, name: m.name, bytes: (m.fileSize ?? 0) + (m.mmProjFileSize ?? 0), detail: m.quantization,
    category: 'redownloadable' as const,
    inUse: state.activeModelId === m.id || state.loadedTextModelId === m.id,
    warning: 'It has to be downloaded again to use it.', remove: () => modelManager.deleteModel(m.id),
  })) };
};

const imageModels: Provider = async () => {
  const { useAppStore } = require('../stores/appStore');
  const { modelManager } = require('../services');
  const state = useAppStore.getState();
  const models: Array<{ id: string; name: string; size?: number; style?: string }> = state.downloadedImageModels;
  return { id: 'image-models', title: 'Image models', items: models.map((m) => ({
    id: m.id, name: m.name, bytes: m.size ?? 0, detail: m.style,
    category: 'redownloadable' as const,
    inUse: state.activeImageModelId === m.id,
    warning: 'It has to be downloaded again to use it.',
    remove: () => modelManager.deleteImageModel(m.id),
  })) };
};

const voices: Provider = async () => {
  const { useNeuralVoices, deleteVoice, voiceCatalog } = require('../atlasVoice/neural');
  const { useAtlasVoiceStore } = require('../atlasVoice/store');
  const { useVoiceProfiles } = require('../atlasVoice/profiles');
  const installed: Record<string, number> = useNeuralVoices.getState().installed;
  const names = new Map<string, string>((voiceCatalog(installed) as Array<{ id: string; name: string }>).map((v) => [v.id, v.name]));
  const voiceState = useAtlasVoiceStore.getState();
  const profileVoices: Array<{ voiceId?: string }> = useVoiceProfiles.getState().profiles ?? [];
  // The current voice, a Read aloud choice, a podcast host or any saved profile may use it.
  const inUse = new Set<string>([
    voiceState.neuralVoice,
    voiceState.readVoiceId,
    ...(voiceState.podcastVoices ?? []),
    ...(voiceState.podcastExtraVoices ?? []),
    ...profileVoices.map((profile) => profile.voiceId ?? ''),
  ]);
  return { id: 'voices', title: 'Natural voices', items: Object.entries(installed).map(([id, bytes]) => ({
    id, name: names.get(id) ?? id, bytes: Number(bytes) || 0,
    category: 'redownloadable' as const, inUse: inUse.has(id),
    warning: 'Anything that speaks with this voice goes back to the phone voice.', remove: () => deleteVoice(id),
  })) };
};

const voiceSamples: Provider = async () => {
  const { useCloneReferences, deleteCloneReference } = require('../atlasVoice/cloneStore');
  const refs: Array<{ id: string; name: string; seconds: number }> = useCloneReferences.getState().references;
  // A sample is a small file (16 kHz, 16-bit, mono), so its size follows from its length.
  return { id: 'voice-samples', title: 'Cloned voice samples', items: refs.map((r) => ({
    id: r.id, name: r.name, bytes: Math.round(r.seconds * 16000 * 2), detail: `${r.seconds.toFixed(1)} s`,
    category: 'personal' as const,
    warning: 'That cloned voice stops working. Your other cloned voices are not affected.', remove: () => deleteCloneReference(r.id),
  })) };
};

const maps: Provider = async () => {
  const { installedMaps, deleteMap } = require('../atlasMaps/maps');
  const list: Array<{ path: string; name: string; size: number }> = await installedMaps();
  return { id: 'maps', title: 'Offline maps', items: list.map((m) => ({
    id: m.path, name: m.name, bytes: m.size, category: 'redownloadable' as const,
    warning: 'That area has no map until it is downloaded again.', remove: () => deleteMap(m.path),
  })) };
};

const recordings: Provider = async () => {
  const RNFS = require('react-native-fs').default ?? require('react-native-fs');
  const { useRecordings } = require('../atlasRecorder/store');
  const { recorderService } = require('../atlasRecorder/recorderService');
  const recs: Array<{ id: string; title: string; audioPath: string; durationSec: number }> = useRecordings.getState().recordings;
  const items: StorageItem[] = [];
  for (const r of recs) {
    const bytes = await RNFS.stat(r.audioPath).then((s: { size: number | string }) => Number(s.size)).catch(() => 0);
    items.push({ id: r.id, name: r.title, bytes, detail: `${Math.round(r.durationSec)} s`,
      category: 'personal' as const,
      warning: 'The audio and its transcript are deleted.', remove: () => recorderService.remove(r.id) });
  }
  return { id: 'recordings', title: 'Recordings', items };
};

const PROVIDERS: Provider[] = [textModels, imageModels, voices, voiceSamples, maps, recordings];

/** Every group that has something in it, biggest group first. A kind that cannot be read is left out, not fatal. */
export async function loadStorageGroups(): Promise<StorageGroup[]> {
  const groups: StorageGroup[] = [];
  for (const provider of PROVIDERS) {
    try { groups.push(await provider()); } catch (skippedError) { /* this kind of storage is not in this build */ logIgnored('storageGroups.ts line 87')(skippedError); }
  }
  const total = (g: StorageGroup) => g.items.reduce((sum, i) => sum + i.bytes, 0);
  return groups.filter((g) => g.items.length > 0).sort((a, b) => total(b) - total(a));
}
