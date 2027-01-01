/** Friendly device names for offline sync: small, pure helpers shared by the service, UI and tests. */

export interface SyncPeer {
  id: string;
  address: string;
  /** The name the other device sends with its invitations and sync messages. */
  name?: string;
  /** A name this person chose for the other device; it survives new names sent by that device. */
  alias?: string;
}

/** A safe, short device or peer name. Control characters are removed and spaces are collapsed. */
export function cleanDeviceName(value: unknown, max = 60): string {
  const printable = Array.from(String(value ?? ''))
    .map((ch) => { const code = ch.charCodeAt(0); return code < 32 || code === 127 ? ' ' : ch; })
    .join('');
  return printable.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** What the list shows: the chosen alias, then the name the device sends, then a short id. Never an empty label. */
export function peerLabel(peer: Pick<SyncPeer, 'id' | 'name' | 'alias'>): string {
  const alias = cleanDeviceName(peer.alias);
  if (alias) return alias;
  const name = cleanDeviceName(peer.name);
  if (name) return name;
  return `Device ${peer.id.slice(0, 8)}`;
}

/** Short text for the last successful sync with one paired device. */
export function peerSyncLabel(lastSync: string | undefined, now = Date.now()): string {
  if (!lastSync) return 'Not synced yet';
  const at = Date.parse(lastSync);
  if (!Number.isFinite(at)) return 'Not synced yet';
  const minutes = Math.floor(Math.max(0, now - at) / 60000);
  if (minutes < 1) return 'Synced just now';
  if (minutes < 60) return `Synced ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Synced ${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Synced yesterday';
  if (days < 30) return `Synced ${days} days ago`;
  return `Synced ${new Date(at).toLocaleDateString()}`;
}
