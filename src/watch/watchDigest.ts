/**
 * Watch list digest: the topics and sources the person follows, each with its last text. Given the fingerprints from the last run,
 * the digest lists only what is new, changed or gone. Unchanged items are counted, not listed. Pure: the caller fetches the text
 * and stores `next`.
 */
import { fingerprint } from '../utils/fingerprint';

export interface WatchItem { id: string; title: string; text: string }

export interface WatchDigest {
  added: WatchItem[];
  changed: WatchItem[];
  removed: string[];
  unchanged: number;
  /** Fingerprints to store for the next run. */
  next: Record<string, string>;
}

export function watchDigest(items: WatchItem[], previous: Record<string, string>): WatchDigest {
  const added: WatchItem[] = [];
  const changed: WatchItem[] = [];
  const next: Record<string, string> = {};
  let unchanged = 0;
  for (const item of items) {
    const fp = fingerprint(item.text);
    next[item.id] = fp;
    if (!(item.id in previous)) added.push(item);
    else if (previous[item.id] !== fp) changed.push(item);
    else unchanged++;
  }
  const removed = Object.keys(previous).filter((id) => !(id in next));
  return { added, changed, removed, unchanged, next };
}
