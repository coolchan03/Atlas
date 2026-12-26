/** Lightweight change signal for platform availability hooks. */
let revision = 0;
const listeners = new Set<() => void>();

export function subscribeAvailability(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function availabilityRevision(): number {
  return revision;
}

/** Call after a probe, permission change or model/key change so screens re-check their dependencies. */
export function notifyAvailabilityChanged(): void {
  revision += 1;
  for (const listener of listeners) listener();
}
