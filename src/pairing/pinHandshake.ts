/**
 * The PIN pairing handshake. Both phones enter the same six digits within one minute. The PIN never crosses the network:
 * each phone stretches it into a key, and the two phones prove to each other that they hold the same key.
 *
 * Each step is recorded on both phones. When a step fails, the phone that saw the failure tells the other one which step
 * failed, so both phones can show the same report. A report is text the person can copy from either phone.
 */
import { sha256 } from 'js-sha256';

export const PIN_LENGTH = 6;
export const PIN_TTL_MS = 60 * 1000;
/** Stretching makes guessing the PIN from a captured exchange slow. Six digits is a small space, so this is the main defence. */
export const PIN_STRETCH_ROUNDS = 20_000;

export type HandshakeStep =
  | 'start' | 'pin-entered' | 'reached-peer' | 'nonce-exchanged' | 'proof-checked' | 'peer-proof-checked' | 'saved' | 'failed';

export type HandshakeFailure =
  | 'expired' | 'wrong-pin' | 'unreachable' | 'peer-timeout' | 'peer-aborted' | 'bad-message' | 'locked';

export interface StepRecord { step: HandshakeStep; at: number; detail?: string }

/** Six decimal digits, from a random source that returns numbers in [0, 1). */
export function createPin(random: () => number): string {
  let pin = '';
  for (let i = 0; i < PIN_LENGTH; i += 1) pin += String(Math.floor(random() * 10));
  return pin;
}

/** Digits only, spaces and dashes removed, so "123 456" and "123-456" are the same PIN. */
export function normalizePin(input: string): string {
  return input.replace(/[\s-]/g, '');
}

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

/**
 * Stretches the PIN into a key bound to the inviting phone's id, so a key made for one phone does not work for another.
 * Both phones compute the same key when they have the same PIN and the same inviter id.
 */
export function stretchPin(pin: string, inviterId: string): string {
  let key = sha256.hmac(`atlas-pair|${inviterId}`, pin);
  for (let i = 0; i < PIN_STRETCH_ROUNDS; i += 1) key = sha256.hmac(key, `${i}|${pin}`);
  return key;
}

/** A proof that the sender holds the key. The role separates the inviter's proof from the joiner's. */
export function proofFor(key: string, role: 'inviter' | 'joiner', nonces: [string, string]): string {
  return sha256.hmac(key, `${role}|${nonces[0]}|${nonces[1]}`);
}

/** Compares two proofs in a way whose timing does not depend on where they first differ. */
export function sameProof(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const FAILURE_TEXT: Record<HandshakeFailure, string> = {
  expired: 'The PIN expired. Start again on both phones.',
  'wrong-pin': 'The PINs did not match. Check the digits on the other phone and try again.',
  unreachable: 'Could not reach the other phone. Check that both phones are on the same Wi-Fi or hotspot.',
  'peer-timeout': 'The other phone did not answer in time.',
  'peer-aborted': 'The other phone stopped the pairing.',
  'bad-message': 'The other phone sent something Atlas did not expect. Update both phones to the same version.',
  locked: 'Unlock Atlas on this phone, then start again.',
};

export function failureText(reason: HandshakeFailure): string {
  return FAILURE_TEXT[reason];
}

/** Keeps the steps one phone went through. The same record is kept on the other phone, so each can show what happened. */
export class HandshakeLog {
  private readonly records: StepRecord[] = [];
  constructor(private readonly role: 'inviter' | 'joiner', private readonly now: () => number = Date.now) {}

  mark(step: HandshakeStep, detail?: string): void {
    this.records.push({ step, at: this.now(), detail });
  }

  fail(reason: HandshakeFailure): HandshakeFailure {
    this.mark('failed', reason);
    return reason;
  }

  steps(): StepRecord[] {
    return this.records.slice();
  }

  /** Text for the person to copy, naming this phone's role so two reports can be told apart. */
  report(): string {
    const lines = this.records.map((r) => {
      const detail = r.detail ? ` (${r.detail})` : '';
      return `${new Date(r.at).toISOString()} ${r.step}${detail}`;
    });
    const last = this.records[this.records.length - 1];
    const outcome = last?.step === 'saved' ? 'Paired.' : last?.step === 'failed' ? failureText(last.detail as HandshakeFailure) : 'Still in progress.';
    return [`Atlas pairing report (${this.role} phone)`, ...lines, outcome].join('\n');
  }
}
