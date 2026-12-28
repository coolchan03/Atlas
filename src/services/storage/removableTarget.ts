/** Removable storage guard: a write requires the same selected volume identity; a new identity needs re-selection. */
export interface StorageIdentity { volumeId: string; mountPath: string }
export interface StorageAdapter {
  current(): StorageIdentity | null;
  write(identity: StorageIdentity, path: string, data: string): Promise<void>;
  read(identity: StorageIdentity, path: string): Promise<string | null>;
}
export interface RemovableSelection { selected: StorageIdentity | null; needsReselect: boolean; lastError?: string }

export function selectRemovable(adapter: StorageAdapter): RemovableSelection {
  const current = adapter.current();
  if (!current) return { selected: null, needsReselect: true, lastError: 'The removable storage is not connected. Reconnect it and select it again.' };
  return { selected: { volumeId: current.volumeId, mountPath: current.mountPath }, needsReselect: false };
}

/**
 * Writes only when the connected volume has the same identity as the selected one. If it vanished or a
 * different volume appeared at the same mount path, the write stops and the caller must select again.
 */
// eslint-disable-next-line max-params -- adapter, selection, target path and bytes read in call order.
export async function writeToRemovable(adapter: StorageAdapter, selection: RemovableSelection, path: string, data: string): Promise<RemovableSelection> {
  if (!selection.selected) return { ...selection, needsReselect: true, lastError: 'Select the removable storage first.' };
  const current = adapter.current();
  if (!current) return { ...selection, needsReselect: true, lastError: 'The removable storage disappeared before the save finished. Nothing was written to another volume. Reconnect it and select it again.' };
  if (current.volumeId !== selection.selected.volumeId) {
    return { ...selection, needsReselect: true, lastError: 'A different removable volume is connected. Select the new volume before writing.' };
  }
  await adapter.write(selection.selected, path, data);
  return selection;
}

export async function readFromRemovable(adapter: StorageAdapter, selection: RemovableSelection, path: string): Promise<{ selection: RemovableSelection; text: string | null }> {
  if (!selection.selected) return { selection: { ...selection, needsReselect: true, lastError: 'Select the removable storage first.' }, text: null };
  const current = adapter.current();
  if (!current || current.volumeId !== selection.selected.volumeId) {
    return { selection: { ...selection, needsReselect: true, lastError: 'The selected removable volume is not connected. Select it again before reading.' }, text: null };
  }
  return { selection, text: await adapter.read(selection.selected, path) };
}
