/**
 * Request bookkeeping between the browser service and the page scripts. Every command gets an unpredictable request
 * token and records the navigation epoch, expected action and page origin. A reply is accepted only when all present
 * checks match. Approval answers never come from page messages, so an approval-shaped message is always refused.
 */
import type { PageReply } from './pageScript';
import { originOf } from '../tools/urlSafety';

export interface PendingEntry {
  /** Unpredictable token embedded in the page script; also used as requestId. */
  id: string;
  /** The command op this request expects. */
  op: string;
  epoch: number;
  /** The page origin when the request was sent, or empty before a page is loaded. */
  origin: string;
  resolve: (reply: PageReply) => void;
}

export type RejectReason = 'bad-shape' | 'forged-approval' | 'unknown-request' | 'wrong-action' | 'stale-epoch' | 'wrong-origin' | 'wrong-sender';

export type AcceptResult = { accepted: true; entry: PendingEntry } | { accepted: false; reason: RejectReason };

let fallbackCounter = 0;

/** A request token with at least 96 bits of randomness when a crypto source exists. */
export function randomRequestId(): string {
  const cryptoObj = (globalThis as { crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array } }).crypto;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return `r${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
  fallbackCounter += 1;
  const a = Math.random().toString(36).slice(2, 10);
  const b = Math.random().toString(36).slice(2, 10);
  return `r${Date.now().toString(36)}${fallbackCounter.toString(36)}${a}${b}`;
}

function isApprovalShaped(reply: Record<string, unknown>): boolean {
  return 'approved' in reply || 'approval' in reply || reply.kind === 'approval' || reply.type === 'approval' || reply.ask === 'approval' || reply.decision === 'allow';
}

/** Tracks pending page requests for one browser instance. */
export class RequestSession {
  private epoch = 0;
  private pending = new Map<string, PendingEntry>();

  get currentEpoch(): number {
    return this.epoch;
  }

  pendingCount(): number {
    return this.pending.size;
  }

  create(op: string, origin: string, resolve: (reply: PageReply) => void): PendingEntry {
    const entry: PendingEntry = { id: randomRequestId(), op, epoch: this.epoch, origin, resolve };
    this.pending.set(entry.id, entry);
    return entry;
  }

  remove(id: string): void {
    this.pending.delete(id);
  }

  /** Ends the current navigation lifetime and returns every request that was still open. */
  invalidate(): PendingEntry[] {
    this.epoch += 1;
    const open = [...this.pending.values()];
    this.pending.clear();
    return open;
  }

  /** Checks a page reply against the pending request: token, action, epoch, origin and sender URL. */
  accept(raw: unknown, meta: { url?: string } = {}): AcceptResult {
    if (!raw || typeof raw !== 'object') return { accepted: false, reason: 'bad-shape' };
    const reply = raw as Record<string, unknown>;
    if (reply.atlas !== 'browser' || typeof reply.requestId !== 'string') return { accepted: false, reason: 'bad-shape' };
    if (isApprovalShaped(reply)) return { accepted: false, reason: 'forged-approval' };
    const entry = this.pending.get(reply.requestId);
    if (!entry) return { accepted: false, reason: 'unknown-request' };
    if (reply.action !== undefined && reply.action !== entry.op) return { accepted: false, reason: 'wrong-action' };
    if (typeof reply.epoch === 'number' && reply.epoch !== entry.epoch) return { accepted: false, reason: 'stale-epoch' };
    if (typeof reply.origin === 'string' && entry.origin !== '' && reply.origin !== entry.origin) {
      return { accepted: false, reason: 'wrong-origin' };
    }
    const sender = meta.url ? originOf(meta.url) : '';
    if (sender !== '' && entry.origin !== '' && sender !== entry.origin) return { accepted: false, reason: 'wrong-sender' };
    this.pending.delete(reply.requestId);
    return { accepted: true, entry };
  }
}
