import logger from '../../utils/logger';

/**
 * One line per sync or pairing event, written to the app log (kept across launches by the crash journal). Both phones write
 * `me=<their id> peer=<the other id>`, so the two logs can be laid side by side: phone A's `peer` is phone B's `me`.
 * Nothing here records chat text, only event names, sizes and counts.
 */
export function syncLog(me: string, peer: string, what: string): void {
  logger.log(`[SYNC me=${me.slice(0, 6)} peer=${peer ? peer.slice(0, 6) : '-'}] ${what}`);
}
