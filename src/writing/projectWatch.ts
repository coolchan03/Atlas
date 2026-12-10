/**
 * The watch digest for a project's documents: which were added, changed or removed since the last check. The digest rules are in
 * watch/watchDigest.ts; this reads the documents' text, keeps the fingerprints from the last check per project, and returns the digest.
 * The app has no separate follow list yet, so the project's own documents are what is watched.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { watchDigest, type WatchDigest, type WatchItem } from '../watch/watchDigest';
import { notebookSources, readNotebookSource } from '../services/notebookSources';

const keyFor = (projectId: string) => `watch-digest:${projectId}`;

async function previousFingerprints(projectId: string): Promise<Record<string, string>> {
  const raw = await AsyncStorage.getItem(keyFor(projectId));
  if (!raw) return {};
  try { return JSON.parse(raw) as Record<string, string>; } catch { return {}; }
}

export async function checkProjectWatch(projectId: string): Promise<WatchDigest> {
  const sources = await notebookSources(projectId);
  const items: WatchItem[] = [];
  for (const s of sources) {
    try {
      const { text } = await readNotebookSource(projectId, s.id);
      items.push({ id: String(s.id), title: s.name, text });
    } catch {
      // A document with no readable text is not watched; it is not counted as removed either.
    }
  }
  const digest = watchDigest(items, await previousFingerprints(projectId));
  await AsyncStorage.setItem(keyFor(projectId), JSON.stringify(digest.next));
  return digest;
}
