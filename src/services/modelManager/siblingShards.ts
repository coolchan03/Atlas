import RNFS from 'react-native-fs';
import { copyFileWithProgress } from './copyFile';
import { resolveUri } from './uri';

function parseSizeInt(size: string | number): number {
  return typeof size === 'string' ? Number.parseInt(size, 10) : size;
}

/** Copy the other shards of a multi-shard GGUF into the models folder. Returns their names and total bytes. */
export async function copySiblingShards(
  shards: Array<{ uri: string; fileName: string; size?: number | null }> = [],
  modelsDir: string,
  onProgress?: (progress: { fraction: number; fileName: string }) => void,
): Promise<{ fileNames: string[]; bytes: number }> {
  const fileNames: string[] = [];
  let bytes = 0;
  for (const shard of shards) {
    const dest = `${modelsDir}/${shard.fileName}`;
    if (await RNFS.exists(dest)) await RNFS.unlink(dest);
    await copyFileWithProgress(resolveUri(shard.uri), dest, {
      knownTotalBytes: shard.size ?? null,
      onProgress: onProgress ? (fraction: number) => onProgress({ fraction, fileName: shard.fileName }) : undefined,
    });
    fileNames.push(shard.fileName);
    bytes += parseSizeInt((await RNFS.stat(dest)).size);
  }
  return { fileNames, bytes };
}
