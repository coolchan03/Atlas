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
