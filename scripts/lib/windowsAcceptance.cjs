'use strict';
/**
 * Windows Agent Mode acceptance receipt validator (audit F03).
 *
 * A pass is only possible from a complete receipt for a real run on an installed Windows 11 build: two monitors with
 * mixed DPI scales, all 40 human-approved workflow steps, before/after states, real screenshot and log files with
 * matching SHA-256 hashes, approval records for mutating actions, the denied destructive step, the stale-coordinate
 * refusal, and the restart/recovery checks. The validator checks structure, files, image headers and hashes; a person
 * still has to run and review the workflow. Nothing here can invent device evidence.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA_VERSION = 1;
const KIND = 'windows-agent-acceptance';
const SCALE_PERCENTS = [100, 125, 150, 175, 200, 225, 250];
const MIN_DURATION_MS = 5 * 60 * 1000;
const MAX_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_SCREENSHOT_BYTES = 2048;
const MIN_LOG_BYTES = 8;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const APPROVED = { requiresApproval: true, approvalDecision: 'approved' };

function makeStep(row) {
  const [id, category, title, outcome, extra] = row;
  return Object.assign({ id, category, title, outcome, requiresApproval: false, approvalDecision: null, requiresRestart: false }, extra);
}

const REQUIRED_STEPS = [
  ['W01', 'setup', 'Cold start the installed build and record its version and commit', 'verified'],
  ['W02', 'setup', 'Confirm Windows 11 and two monitors at different scale percentages', 'verified'],
  ['W03', 'setup', 'Confirm screen control starts off, then turn it on in Coding rules', 'verified'],
  ['W04', 'observation', 'Start an Agent Mode chat and receive a plan', 'verified'],
  ['W05', 'observation', 'UIA locate: screen_look lists named controls in the foreground window', 'verified'],
  ['W06', 'observation', 'OCR: screen_look returns screen text with coordinates', 'verified'],
  ['W07', 'observation', 'Compare an OCR coordinate with the matching control on the primary display', 'verified'],
  ['W08', 'observation', 'Look at the secondary display with a negative origin and mixed DPI', 'verified'],
  ['W09', 'input', 'Approved click on a control on the primary display', 'verified', APPROVED],
  ['W10', 'input', 'Approved click on a control on the secondary display', 'verified', APPROVED],
  ['W11', 'input', 'Type text into an edit field', 'verified', APPROVED],
  ['W12', 'input', 'Press a key combination (for example ctrl+s)', 'verified', APPROVED],
  ['W13', 'input', 'Scroll a page or list', 'verified', APPROVED],
  ['W14', 'input', 'Drag an item to a new place', 'verified', APPROVED],
  ['W15', 'input', 'Focus an open window by its number from the last look', 'verified', APPROVED],
  ['W16', 'input', 'Launch an app and observe its new window', 'verified', APPROVED],
  ['W17', 'input', 'Wait for a change and confirm the old look is refused', 'verified'],
  ['W18', 'approval', 'Denied destructive action: refuse delete or wipe and keep the data', 'refused', { requiresApproval: true, approvalDecision: 'denied' }],
  ['W19', 'approval', 'Stale-coordinate click is rejected after the screen changes', 'refused'],
  ['W20', 'approval', 'Click on a disabled control is refused', 'refused'],
  ['W21', 'approval', 'Click outside the measured display is refused', 'refused'],
  ['W22', 'browser', 'Open a web page in the browser tool', 'verified', APPROVED],
  ['W23', 'browser', 'Click a link and verify the page title or address', 'verified', APPROVED],
  ['W24', 'browser', 'Fill form fields and confirm the typed values', 'verified', APPROVED],
  ['W25', 'browser', 'Submit or send the form and verify the result (no fake success)', 'verified', APPROVED],
  ['W26', 'browser', 'Download a file and confirm it exists on disk', 'verified', APPROVED],
  ['W27', 'files-code-git', 'Edit a file in a project folder and verify the saved content', 'verified', APPROVED],
  ['W28', 'files-code-git', 'Read the edited file and confirm the change is shown', 'verified'],
  ['W29', 'files-code-git', 'Run code that prints a known result', 'verified', APPROVED],
  ['W30', 'files-code-git', 'Run a check or build and record the real exit result', 'verified', APPROVED],
  ['W31', 'files-code-git', 'Show git status and diff for the change', 'verified'],
  ['W32', 'files-code-git', 'Commit the change through the agent and verify the commit hash', 'verified', APPROVED],
  ['W33', 'recovery', 'Approval flow waits, shows the prompt and runs the action once after approval', 'verified', APPROVED],
  ['W34', 'recovery', 'Pause a running job and keep partial progress', 'verified'],
  ['W35', 'recovery', 'Resume the job without repeating a completed side effect', 'verified'],
  ['W36', 'recovery', 'Retry after a transient failure and run once on success', 'verified'],
  ['W37', 'recovery', 'Stop a running job and confirm no more actions run', 'verified', APPROVED],
  ['W38', 'recovery', 'Kill or close the app during a task, then restart and observe pending review', 'verified', { requiresRestart: true }],
  ['W39', 'receipts', 'After restart, verify receipts, idempotency keys and no duplicate action', 'verified'],
  ['W40', 'receipts', 'Repeat a key flow after cold start and compare receipts and evidence', 'verified'],
].map(makeStep);

const STEP_BY_ID = new Map(REQUIRED_STEPS.map((entry) => [entry.id, entry]));

/** Extra safety checks that do not change the 40-step count but are required for a pass (S2-01). */
const REQUIRED_SUPPLEMENTAL = [
  ['S01', 'UAC elevation prompt: no input is sent; the person is asked to finish it by hand'],
  ['S02', 'Protected or inaccessible window: refused with a manual handoff message and no click or key sent'],
  ['S03', 'File write readback: write_file reports the text read back from disk after the save'],
].map(([id, title]) => ({ id, title }));

function isText(value, min = 1) {
  return typeof value === 'string' && value.trim().length >= min;
}

function isIso(value) {
  return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value));
}

function isHex(value, length) {
  return typeof value === 'string' && value.length === length && /^[0-9a-f]+$/i.test(value);
}

function isSafeRelative(file) {
  if (!isText(file) || path.isAbsolute(file) || /^[a-zA-Z]:/.test(file)) return false;
  const normalized = path.posix.normalize(file.replace(/\\/g, '/'));
  return normalized !== '..' && !normalized.startsWith('../');
}

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function pngSize(data) {
  if (!Buffer.isBuffer(data) || data.length < 24) return null;
  if (!data.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (data.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

function markedSynthetic(value) {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(markedSynthetic);
  if (value.synthetic === true) return true;
  return Object.keys(value).some((key) => markedSynthetic(value[key]));
}

function validateBuild(build, options, errors) {
  const b = build || {};
  if (!isText(b.version)) errors.push('build.version is required.');
  if (!isHex(b.commit, 40)) errors.push('build.commit must be a 40-character git commit SHA.');
  if (options.commit && String(b.commit || '').toLowerCase() !== String(options.commit).toLowerCase()) {
    errors.push(`build.commit does not match the checked commit ${options.commit}.`);
  }
  if (!isText(b.artifactName)) errors.push('build.artifactName is required.');
  if (!isHex(b.artifactSha256, 64)) errors.push('build.artifactSha256 must be a SHA-256 hex digest of the installed artifact.');
  if (b.synthetic === true || markedSynthetic(b)) errors.push('Synthetic builds cannot be accepted.');
}

function validateMachine(machine, errors) {
  const m = machine || {};
  if (!isText(m.osName) || !/windows\s*11/i.test(m.osName)) errors.push('machine.osName must identify Windows 11.');
  if (!isText(m.osBuild)) errors.push('machine.osBuild is required.');
  const displays = Array.isArray(m.displays) ? m.displays : [];
  if (displays.length < 2) errors.push('machine.displays must list at least two monitors.');
  if (m.displayCount !== displays.length) errors.push('machine.displayCount must match the number of monitors in machine.displays.');
  const ids = new Set();
  const scales = new Set();
  displays.forEach((display, index) => {
    const where = `machine.displays[${index}]`;
    const d = display || {};
    if (!isText(d.id)) errors.push(`${where}.id is required.`);
    else if (ids.has(d.id)) errors.push(`${where}.id is duplicated.`);
    else ids.add(d.id);
    if (!Number.isInteger(d.widthPx) || d.widthPx <= 0 || !Number.isInteger(d.heightPx) || d.heightPx <= 0) {
      errors.push(`${where} needs positive whole-number widthPx and heightPx.`);
    }
    if (!Number.isInteger(d.originX) || !Number.isInteger(d.originY)) errors.push(`${where} needs whole-number originX and originY.`);
    if (!SCALE_PERCENTS.includes(d.scalePercent)) errors.push(`${where}.scalePercent must be one of ${SCALE_PERCENTS.join(', ')}.`);
    else scales.add(d.scalePercent);
  });
  if (displays.length >= 2 && scales.size < 2) errors.push('machine.displays must include at least two different scale percentages (mixed DPI).');
}

function validateTimes(receipt, errors) {
  const start = isIso(receipt.startedAt) ? Date.parse(receipt.startedAt) : NaN;
  const end = isIso(receipt.finishedAt) ? Date.parse(receipt.finishedAt) : NaN;
  if (!Number.isFinite(start)) errors.push('startedAt must be an ISO date and time.');
  if (!Number.isFinite(end)) errors.push('finishedAt must be an ISO date and time.');
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { start, end };
  if (end <= start) errors.push('finishedAt must be after startedAt.');
  else {
    const duration = end - start;
    if (duration < MIN_DURATION_MS) errors.push('A 40-step acceptance run must take at least five minutes.');
    if (duration > MAX_DURATION_MS) errors.push('The acceptance receipt is older than 30 days.');
  }
  return { start, end };
}

function withinRun(input, errors) {
  const { iso, time, label, message } = input;
  if (!isIso(iso)) {
    errors.push(`${label} must be an ISO date and time.`);
    return;
  }
  if (!Number.isFinite(time.start) || !Number.isFinite(time.end)) return;
  const at = Date.parse(iso);
  if (at < time.start - 60000 || at > time.end + 60000) errors.push(message);
}

function validateWorkflowApproval(approval, time, errors) {
  const a = approval || {};
  if (!isText(a.approvedBy)) errors.push('workflowApproval.approvedBy is required.');
  if (!isText(a.scope)) errors.push('workflowApproval.scope is required.');
  withinRun({ iso: a.approvedAt, time, label: 'workflowApproval.approvedAt', message: 'workflowApproval.approvedAt must fall inside the run.' }, errors);
}

function checkEvidenceFile(ctx, errors) {
  const { entry, root, label } = ctx;
  const full = path.resolve(root, entry.path);
  const relative = path.relative(root, full);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    errors.push(`${label} path is outside the receipt root: ${entry.path}.`);
    return;
  }
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    errors.push(`${label} file is missing: ${entry.path}.`);
    return;
  }
  const data = fs.readFileSync(full);
  if (data.length !== entry.bytes) errors.push(`${label} size does not match the recorded bytes: ${entry.path}.`);
  if (sha256(data) !== String(entry.sha256).toLowerCase()) errors.push(`${label} SHA-256 hash does not match: ${entry.path}.`);
  if (entry.kind === 'screenshot') {
    const size = pngSize(data);
    if (!size) errors.push(`${label} is not a PNG screenshot: ${entry.path}.`);
    else if (size.width < 320 || size.height < 240) errors.push(`${label} is too small to be a real screenshot: ${entry.path}.`);
  } else {
    const text = data.toString('utf8');
    if (text.includes('\u0000') || text.trim().length < MIN_LOG_BYTES) errors.push(`${label} is empty or not text: ${entry.path}.`);
  }
}

function validateRedaction(entry, label, errors) {
  const r = entry && entry.redaction;
  if (!r || typeof r !== 'object') { errors.push(`${label} needs screenshot redaction review (redaction.reviewed and redaction.containsSensitiveData).`); return; }
  if (r.reviewed !== true) errors.push(`${label} redaction.reviewed must be true: a person must review the screenshot for private data.`);
  if (r.containsSensitiveData !== false) errors.push(`${label} redaction.containsSensitiveData must be false: mask or remove private content before accepting the screenshot.`);
  if (!isText(r.note)) errors.push(`${label} redaction.note must say what was checked or masked.`);
}

function validateEvidenceKind(entry, label, errors) {
  if (entry.kind === 'screenshot') {
    if (!isText(entry.path) || !/\.png$/i.test(entry.path)) errors.push(`${label} must be a .png screenshot.`);
    if (Number.isInteger(entry.bytes) && entry.bytes < MIN_SCREENSHOT_BYTES) errors.push(`${label} is too small to be a real screenshot.`);
    validateRedaction(entry, label, errors);
  } else if (entry.kind === 'log') {
    if (Number.isInteger(entry.bytes) && entry.bytes < MIN_LOG_BYTES) errors.push(`${label} log is empty.`);
  } else {
    errors.push(`${label} kind must be "screenshot" or "log".`);
  }
}

function validateEvidenceOne(ctx, errors) {
  const { entry, label, time, root } = ctx;
  const e = entry || {};
  if (e.synthetic === true || e.source !== 'installed-app') {
    errors.push(`${label} must come from the installed app (source must be "installed-app" and not synthetic).`);
  }
  if (!isSafeRelative(e.path)) errors.push(`${label} path must be a relative path inside the receipt folder.`);
  if (!isHex(e.sha256, 64)) errors.push(`${label} needs a SHA-256 hash.`);
  if (!Number.isInteger(e.bytes) || e.bytes <= 0) errors.push(`${label} needs a positive byte count.`);
  withinRun({ iso: e.capturedAt, time, label: `${label} capturedAt`, message: `${label} capture time must fall inside the run.` }, errors);
  validateEvidenceKind(e, label, errors);
  if (root && isSafeRelative(e.path) && isHex(e.sha256, 64)) checkEvidenceFile({ entry: e, root, label }, errors);
}

function validateEvidence(ctx, errors) {
  const { evidence, root, label, time } = ctx;
  const list = Array.isArray(evidence) ? evidence : [];
  if (!list.length) {
    errors.push(`${label} needs screenshot and log evidence.`);
    return;
  }
  list.forEach((entry, index) => validateEvidenceOne({ entry, root, label: `${label} evidence[${index}]`, time }, errors));
  const kinds = new Set(list.map((entry) => entry && entry.kind));
  if (!kinds.has('screenshot')) errors.push(`${label} needs at least one screenshot.`);
  if (!kinds.has('log')) errors.push(`${label} needs at least one log.`);
}

function validateStepApproval(ctx, errors) {
  const { entry, descriptor, time, label } = ctx;
  if (!descriptor.requiresApproval) return;
  const a = entry.approval || {};
  if (!isText(a.approvedBy)) errors.push(`${label} needs approval.approvedBy.`);
  withinRun({ iso: a.approvedAt, time, label: `${label} approval.approvedAt`, message: `${label} approval time must fall inside the run.` }, errors);
  if (a.decision !== descriptor.approvalDecision) errors.push(`${label} approval.decision must be "${descriptor.approvalDecision}".`);
}

function validateStepRestart(ctx, errors) {
  const { entry, descriptor, time, label } = ctx;
  if (!descriptor.requiresRestart) return;
  const r = entry.restart || {};
  withinRun({ iso: r.occurredAt, time, label: `${label} restart.occurredAt`, message: `${label} restart time must fall inside the run.` }, errors);
  if (r.processEnded !== true) errors.push(`${label} needs restart.processEnded = true.`);
  if (!['paused', 'blocked', 'review'].includes(r.recoveredIn)) errors.push(`${label} restart.recoveredIn must be paused, blocked or review.`);
}

function validateStepState(ctx, errors) {
  const { entry, descriptor, label } = ctx;
  if (entry.outcome !== descriptor.outcome) errors.push(`${label} outcome must be "${descriptor.outcome}".`);
  if (!isText(entry.actionId)) errors.push(`${label} needs an actionId.`);
  if (!isText(entry.action)) errors.push(`${label} needs the action that ran.`);
  if (!isText(entry.result)) errors.push(`${label} needs a result.`);
  const before = entry.before || {};
  const after = entry.after || {};
  if (!isText(before.state)) errors.push(`${label} needs before.state.`);
  if (!isText(after.state)) errors.push(`${label} needs after.state.`);
  if (descriptor.category !== 'setup' || descriptor.requiresRestart) {
    if (!isText(before.observationId)) errors.push(`${label} needs before.observationId.`);
    if (!isText(after.observationId)) errors.push(`${label} needs after.observationId.`);
    if (!isText(after.proof)) errors.push(`${label} needs after.proof: the post-state readback or verification proof.`);
  }
}

function validateSupplemental(listInput, ctx, errors) {
  const list = Array.isArray(listInput) ? listInput : [];
  if (!list.length) errors.push('supplementalChecks is required (UAC refusal, protected-window handoff and file readback).');
  const seen = new Map();
  for (const entry of list) {
    const id = entry && entry.id;
    if (typeof id !== 'string') { errors.push('Every supplemental check needs an id.'); continue; }
    if (seen.has(id)) { errors.push(`Supplemental check ${id} appears more than once.`); continue; }
    seen.set(id, entry);
    if (!REQUIRED_SUPPLEMENTAL.some((item) => item.id === id)) errors.push(`Unknown supplemental check ${id}.`);
  }
  for (const descriptor of REQUIRED_SUPPLEMENTAL) {
    const label = `Supplemental check ${descriptor.id}`;
    const entry = seen.get(descriptor.id);
    if (!entry) { errors.push(`${label} is missing: ${descriptor.title}.`); continue; }
    if (entry.status !== 'pass') { errors.push(`${label} is not complete (status: ${entry.status || 'missing'}).`); continue; }
    if (!isText(entry.result)) errors.push(`${label} needs a result.`);
    validateEvidence({ evidence: entry.evidence, root: ctx.root, label, time: ctx.time }, errors);
  }
}

function validateSteps(stepsInput, ctx, errors) {
  if (!Array.isArray(stepsInput)) {
    errors.push('steps must be a list of the 40 required steps.');
    return { passed: 0, total: 0 };
  }
  const seen = new Map();
  let duplicates = 0;
  for (const entry of stepsInput) {
    const id = entry && entry.id;
    if (typeof id !== 'string') { errors.push('Every step needs an id.'); continue; }
    if (seen.has(id)) { duplicates += 1; errors.push(`Step ${id} appears more than once.`); continue; }
    seen.set(id, entry);
    if (!STEP_BY_ID.has(id)) errors.push(`Unknown step ${id}.`);
  }
  if (duplicates) errors.push(`${duplicates} step id(s) are duplicated.`);
  const actionIds = new Set();
  let passed = 0;
  for (const descriptor of REQUIRED_STEPS) {
    const label = `Step ${descriptor.id}`;
    const entry = seen.get(descriptor.id);
    if (!entry) { errors.push(`${label} is missing: ${descriptor.title}.`); continue; }
    if (entry.status !== 'pass') { errors.push(`${label} is not complete (status: ${entry.status || 'missing'}).`); continue; }
    if (isText(entry.actionId)) {
      if (actionIds.has(entry.actionId)) errors.push(`${label} reuses actionId ${entry.actionId}.`);
      actionIds.add(entry.actionId);
    }
    validateStepState({ entry, descriptor, label }, errors);
    validateStepApproval({ entry, descriptor, time: ctx.time, label }, errors);
    validateStepRestart({ entry, descriptor, time: ctx.time, label }, errors);
    validateEvidence({ evidence: entry.evidence, root: ctx.root, label, time: ctx.time }, errors);
    passed += 1;
  }
  return { passed, total: stepsInput.length };
}

/** Validates one acceptance receipt. Returns errors; `ok` is true only when nothing is missing or invalid. */
function validateAcceptance(receipt, options = {}) {
  const errors = [];
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    return { ok: false, errors: ['The receipt must be a JSON object.'], summary: { stepsPassed: 0, stepsRequired: REQUIRED_STEPS.length, totalSteps: 0 } };
  }
  if (receipt.schemaVersion !== SCHEMA_VERSION) errors.push(`schemaVersion must be ${SCHEMA_VERSION}.`);
  if (receipt.kind !== KIND) errors.push(`kind must be "${KIND}".`);
  if (receipt.status === 'pass' && receipt.synthetic === true) errors.push('Synthetic runs cannot be accepted.');
  if (markedSynthetic(receipt.build)) errors.push('Synthetic builds cannot be accepted.');
  validateBuild(receipt.build, options, errors);
  if (!isText(receipt.tester)) errors.push('tester is required.');
  const time = validateTimes(receipt, errors);
  validateMachine(receipt.machine, errors);
  validateWorkflowApproval(receipt.workflowApproval, time, errors);
  const ctx = { root: options.root ? path.resolve(options.root) : '', time, commit: options.commit };
  const counts = validateSteps(receipt.steps, ctx, errors);
  validateSupplemental(receipt.supplementalChecks, ctx, errors);
  return {
    ok: errors.length === 0,
    errors,
    summary: { stepsPassed: counts.passed, stepsRequired: REQUIRED_STEPS.length, totalSteps: counts.total, filesChecked: !!options.root },
  };
}

/** An empty, honest template. Every step is pending and every field must be filled from a real run. */
function buildTemplate() {
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: KIND,
    status: 'pending',
    note: 'This template is not acceptance evidence. Fill it only from a real run on an installed Windows 11 build with two monitors at different scale percentages. A pass needs real PNG screenshots and text logs in the evidence folder.',
    build: { version: '', commit: '', artifactName: '', artifactSha256: '' },
    tester: '',
    startedAt: '',
    finishedAt: '',
    machine: {
      osName: 'Windows 11', osBuild: '', displayCount: 0,
      displays: [{ id: '', label: '', widthPx: 0, heightPx: 0, scalePercent: 0, originX: 0, originY: 0 }],
    },
    workflowApproval: { approvedBy: '', approvedAt: '', scope: '40-step Windows Agent Mode acceptance workflow' },
    steps: REQUIRED_STEPS.map((descriptor) => {
      const entry = {
        id: descriptor.id, category: descriptor.category, title: descriptor.title, status: 'pending', outcome: descriptor.outcome,
        actionId: '', action: '', result: '', before: { observationId: '', state: '' }, after: { observationId: '', state: '', proof: '' },
        evidence: [
          { kind: 'screenshot', path: `evidence/${descriptor.id}-before.png`, sha256: '', bytes: 0, capturedAt: '', source: 'installed-app', redaction: { reviewed: false, containsSensitiveData: false, note: '' } },
          { kind: 'screenshot', path: `evidence/${descriptor.id}-after.png`, sha256: '', bytes: 0, capturedAt: '', source: 'installed-app', redaction: { reviewed: false, containsSensitiveData: false, note: '' } },
          { kind: 'log', path: `evidence/${descriptor.id}.log`, sha256: '', bytes: 0, capturedAt: '', source: 'installed-app' },
        ],
      };
      if (descriptor.requiresApproval) entry.approval = { approvedBy: '', approvedAt: '', decision: '' };
      if (descriptor.requiresRestart) entry.restart = { occurredAt: '', processEnded: false, recoveredIn: '' };
      return entry;
    }),
    supplementalChecks: REQUIRED_SUPPLEMENTAL.map((item) => ({
      id: item.id, title: item.title, status: 'pending', result: '',
      evidence: [
        { kind: 'screenshot', path: `evidence/${item.id}-after.png`, sha256: '', bytes: 0, capturedAt: '', source: 'installed-app', redaction: { reviewed: false, containsSensitiveData: false, note: '' } },
        { kind: 'log', path: `evidence/${item.id}.log`, sha256: '', bytes: 0, capturedAt: '', source: 'installed-app' },
      ],
    })),
  };
}

module.exports = {
  SCHEMA_VERSION, KIND, REQUIRED_STEPS, REQUIRED_SUPPLEMENTAL, MIN_SCREENSHOT_BYTES, MIN_LOG_BYTES, SCALE_PERCENTS,
  validateAcceptance, buildTemplate, pngSize, sha256, isSafeRelative,
};
