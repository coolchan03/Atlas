'use strict';

// Risk tiers for Atlas tools exposed through OpenClaw. The Atlas bridge
// enforces these itself. OpenClaw's exec approvals are not a per-user
// authorization boundary, so they cannot be the only check.
//
//   read    - reads Atlas data. Always allowed.
//   write   - changes Atlas data. Needs approval for each call.
//   device  - touches the phone, board, or other hardware. Needs approval.
//   system  - host-level control. Out of scope; always denied.

const TIERS = Object.freeze({
  READ: 'read',
  WRITE: 'write',
  DEVICE: 'device',
  SYSTEM: 'system',
});

const APPROVAL_TIERS = new Set([TIERS.WRITE, TIERS.DEVICE]);

// Returns { allowed, needsApproval, reason }. `approved` must be the literal
// true, given by the user for this one call. Anything else is not approval.
function authorize({ tier, approved = false } = {}) {
  if (tier === TIERS.READ) {
    return { allowed: true, needsApproval: false, reason: 'read tier' };
  }
  if (APPROVAL_TIERS.has(tier)) {
    if (approved === true) {
      return { allowed: true, needsApproval: false, reason: 'approved for this call' };
    }
    return { allowed: false, needsApproval: true, reason: `${tier} tier needs approval` };
  }
  if (tier === TIERS.SYSTEM) {
    return { allowed: false, needsApproval: false, reason: 'system tier is out of scope' };
  }
  return { allowed: false, needsApproval: false, reason: 'unknown tier' };
}

module.exports = { TIERS, authorize };
