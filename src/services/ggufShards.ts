/**
 * Multi-shard GGUF grouping. A model split by llama.cpp's tooling ships as
 * `<name>-00001-of-00004.gguf` ... `<name>-00004-of-00004.gguf`. The listing shows
 * one model: the first shard is the file that gets loaded (llama.cpp finds its
 * siblings next to it), and the download fetches every shard into one directory.
 */
import type { ModelFile } from '../types';

const SHARD_PATTERN = /^(.*)-(\d{5})-of-(\d{5})\.gguf$/;

export interface ShardInfo {
  /** Shared prefix of every shard in the set (path without the -NNNNN-of-MMMMM suffix). */
  group: string;
  index: number;
  total: number;
}

/** Parse a shard file name. Returns null for a single-file GGUF. */
export function parseShard(path: string): ShardInfo | null {
  const match = path.match(SHARD_PATTERN);
  if (!match) return null;
  const index = Number(match[2]);
  const total = Number(match[3]);
  if (index < 1 || index > total) return null;
  return { group: match[1], index, total };
}

/**
 * Collapse shard sets into one entry each. A set is kept only when all of its shards
 * are present; an incomplete set is dropped rather than offered as a model that can't load.
 * Single-file GGUFs pass through unchanged. The output keeps the input order of the first
 * entry in each group.
 */
export function groupShardedFiles(files: ModelFile[]): ModelFile[] {
  const byGroup = new Map<string, Array<{ file: ModelFile; info: ShardInfo }>>();
  const out: Array<ModelFile | { group: string }> = [];

  for (const file of files) {
    const info = parseShard(file.name);
    if (!info) {
      out.push(file);
      continue;
    }
    const members = byGroup.get(info.group);
    if (members) {
      members.push({ file, info });
    } else {
      byGroup.set(info.group, [{ file, info }]);
      out.push({ group: info.group });
    }
  }

  const result: ModelFile[] = [];
  for (const entry of out) {
    if (!('group' in entry)) {
      result.push(entry);
      continue;
    }
    const members = byGroup.get(entry.group) ?? [];
    const total = members[0]?.info.total ?? 0;
    const complete = members.length === total && new Set(members.map(m => m.info.index)).size === total;
    if (!complete) continue;
    const ordered = [...members].sort((a, b) => a.info.index - b.info.index);
    const first = ordered[0].file;
    result.push({
      ...first,
      size: ordered.reduce((sum, m) => sum + m.file.size, 0),
      shards: ordered.map(m => ({ name: m.file.name, size: m.file.size, downloadUrl: m.file.downloadUrl })),
    });
  }
  return result;
}

/**
 * A complete multi-shard GGUF set (name-00001-of-00004.gguf ... name-00004-of-00004.gguf), in shard order.
 * Returns null when the selection is anything else.
 */
export function orderedShardSet<T extends { name: string | null }>(files: T[]): Array<T & { name: string }> | null {
  if (files.length < 2) return null;
  const parsed = files.map(f => ({ file: f, info: parseShard(f.name ?? '') }));
  if (parsed.some(p => !p.info)) return null;
  const { group, total } = parsed[0].info!;
  if (parsed.some(p => p.info!.group !== group || p.info!.total !== total)) return null;
  if (new Set(parsed.map(p => p.info!.index)).size !== total || files.length !== total) return null;
  return parsed
    .sort((a, b) => a.info!.index - b.info!.index)
    .map(p => ({ ...p.file, name: p.file.name ?? '' }));
}

