'use strict';
/**
 * Controller lease for Windows screen control (audit A04).
 *
 * One task or session owns the screen at a time. A look starts or renews that owner's lease and records the full
 * identity of the controlled window. Only observations made under the same lease and window can be used for an
 * action. A lease expires after a short idle period, and the host can release or cancel it. Renderer requests may
 * not invent approved or enabled flags; the lease id is a routing label, not a permission.
 */
const LEASE_ID = /^[A-Za-z0-9_.:@-]{1,128}$/;
const LEGACY_LEASE = 'legacy';
const DEFAULT_TTL_MS = 30 * 1000;

function screenError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/** The lease id on a request, or the legacy implicit owner when an old caller sends none. */
function leaseIdOf(req) {
  const raw = req && req.leaseId;
  if (raw === undefined || raw === null || raw === '') return LEGACY_LEASE;
  if (typeof raw !== 'string' || !LEASE_ID.test(raw)) {
    throw screenError('SCREEN_LEASE_INVALID', 'The screen-control lease id is not valid. Use letters, digits, dot, dash, underscore, colon or at sign, up to 128 characters.');
  }
  return raw;
}

/** True when the request named an explicit task/session lease. */
function hasExplicitLease(req) {
  return leaseIdOf(req) !== LEGACY_LEASE;
}

function windowIdentity(data) {
  return Object.freeze({
    hwnd: data?.hwnd ?? null,
    processId: data?.processId ?? null,
    title: String(data?.title ?? data?.window ?? ''),
  });
}

/** Creates the in-memory lease store for one screen controller. */
function createLeaseStore({ now = Date.now, ttlMs = DEFAULT_TTL_MS } = {}) {
  let active = null;
  let sequence = 0;

  function expired(lease, at) {
    return !lease || at >= lease.expiresAt;
  }

  function clearExpired() {
    if (active && expired(active, now())) active = null;
  }

  /** Claims or renews the lease for a new look. Throws a typed conflict when another owner controls the screen. */
  function acquire(req, identity) {
    const id = leaseIdOf(req);
    const at = now();
    clearExpired();
    if (active && active.leaseId !== id) {
      throw screenError('SCREEN_LEASE_CONFLICT', `Another task (${active.leaseId}) is controlling the screen. Wait for it to finish or cancel that task before looking again.`);
    }
    const created = !active || active.leaseId !== id;
    active = {
      leaseId: id,
      explicit: id !== LEGACY_LEASE,
      token: created ? ++sequence : active.token,
      createdAt: created ? at : active.createdAt,
      renewedAt: at,
      expiresAt: at + ttlMs,
      window: identity ? windowIdentity(identity) : (active ? active.window : null),
    };
    return { ...active };
  }

  /** Validates an active lease for an action and renews its idle timer. */
  function requireActive(req) {
    const id = leaseIdOf(req);
    const at = now();
    if (active && expired(active, at)) {
      active = null;
      throw screenError('SCREEN_LEASE_EXPIRED', 'The screen-control lease expired. Look at the screen again to take control.');
    }
    if (!active) throw screenError('SCREEN_LEASE_REQUIRED', 'Look at the screen first (screen_look) so the task owns a current screen lease.');
    if (active.leaseId !== id) {
      throw screenError('SCREEN_LEASE_CONFLICT', `Another task (${active.leaseId}) is controlling the screen. Wait for it to finish or cancel that task.`);
    }
    active.renewedAt = at;
    active.expiresAt = at + ttlMs;
    return { ...active };
  }

  /** Checks that an observation belongs to the lease and to the window identity recorded for that lease. */
  function assertObservationOwner(lease, observation, req) {
    const requested = leaseIdOf(req);
    if (lease.leaseId !== requested || observation?.leaseId !== requested) {
      throw screenError('SCREEN_OBSERVATION_OWNER', 'That screen observation belongs to another task. Look at the screen again for this task.');
    }
    const observed = observation.windowIdentity || windowIdentity(observation);
    if (lease.window && (String(observed.hwnd ?? '') !== String(lease.window.hwnd ?? '')
      || String(observed.processId ?? '') !== String(lease.window.processId ?? '')
      || String(observed.title ?? '') !== String(lease.window.title ?? ''))) {
      throw screenError('SCREEN_WINDOW_CHANGED', 'The controlled window changed since the last look. Look at the screen again first.');
    }
  }

  /** Releases a lease, or all control when `all` is true. Only the owner can release its explicit lease. */
  function release(req, all = false) {
    if (!active) return { released: false, leaseId: null };
    if (all) {
      const id = active.leaseId;
      active = null;
      return { released: true, leaseId: id };
    }
    const id = leaseIdOf(req);
    if (active.leaseId !== id) {
      throw screenError('SCREEN_LEASE_CONFLICT', `Task ${id} does not own the screen-control lease.`);
    }
    active = null;
    return { released: true, leaseId: id };
  }

  /** Cancels the caller's lease. Returns false when no lease is active or another task owns it. */
  function cancel(req) {
    clearExpired();
    if (!active) return { cancelled: false, leaseId: leaseIdOf(req) };
    const id = leaseIdOf(req);
    if (active.leaseId !== id) {
      throw screenError('SCREEN_LEASE_CONFLICT', `Task ${id} does not own the screen-control lease.`);
    }
    active = null;
    return { cancelled: true, leaseId: id };
  }

  function revokeAll() {
    const had = active !== null;
    active = null;
    return had;
  }

  function status() {
    clearExpired();
    if (!active) return { active: false };
    return {
      active: true,
      leaseId: active.leaseId,
      explicit: active.explicit,
      createdAt: active.createdAt,
      renewedAt: active.renewedAt,
      expiresAt: active.expiresAt,
      remainingMs: Math.max(0, active.expiresAt - now()),
      window: active.window ? { ...active.window } : null,
    };
  }

  return { acquire, requireActive, assertObservationOwner, release, cancel, revokeAll, status, leaseIdOf };
}

module.exports = {
  LEGACY_LEASE, DEFAULT_TTL_MS, LEASE_ID, screenError, leaseIdOf, hasExplicitLease,
  windowIdentity, createLeaseStore,
};
