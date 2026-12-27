/**
 * F03 Windows Agent Mode acceptance harness: an empty template must fail, a complete receipt with real files passes,
 * and missing, synthetic or mismatched evidence must be refused.
 */
import crypto from 'crypto';
import { spawnSync, execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const { REQUIRED_STEPS, buildTemplate, validateAcceptance, pngSize } = require('../../../scripts/lib/windowsAcceptance.cjs');

const repoRoot = path.join(__dirname, '../../..');
const cli = path.join(repoRoot, 'scripts/windows-acceptance.cjs');
const COMMIT = 'a'.repeat(40);
const REDACTION = { reviewed: true, containsSensitiveData: false, note: 'Checked: no passwords, tokens or private chats are visible.' };
const START = '2026-12-25T10:00:00.000Z';
const END = '2026-12-25T11:30:00.000Z';

function makePng(width = 1280, height = 720, size = 4096): Buffer {
  const data = Buffer.alloc(size, 0x2a);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data, 0);
  data.write('IHDR', 12, 'ascii');
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
}

function writeEvidence(dir: string, rel: string, data: Buffer) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
  return { path: rel, bytes: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
}

function makeRun() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-win-accept-'));
  const receipt: any = buildTemplate();
  receipt.build = { version: '0.0.605', commit: COMMIT, artifactName: 'Atlantis-Setup.exe', artifactSha256: 'b'.repeat(64) };
  receipt.tester = 'QA tester';
  receipt.startedAt = START;
  receipt.finishedAt = END;
  receipt.machine = {
    osName: 'Windows 11 Pro', osBuild: '26100.1742', displayCount: 2,
    displays: [
      { id: 'display-1', label: 'Primary', widthPx: 1920, heightPx: 1080, scalePercent: 100, originX: 0, originY: 0 },
      { id: 'display-2', label: 'Left', widthPx: 2880, heightPx: 1620, scalePercent: 150, originX: -2880, originY: 0 },
    ],
  };
  receipt.workflowApproval = { approvedBy: 'QA tester', approvedAt: '2026-12-25T10:00:30.000Z', scope: '40-step Windows Agent Mode acceptance workflow' };
  receipt.steps = receipt.steps.map((templateStep: any, index: number) => {
    const required = REQUIRED_STEPS.find((entry: any) => entry.id === templateStep.id);
    const id = templateStep.id;
    const before = writeEvidence(dir, `evidence/${id}-before.png`, makePng());
    const after = writeEvidence(dir, `evidence/${id}-after.png`, makePng());
    const log = writeEvidence(dir, `evidence/${id}.log`, Buffer.from(`Step ${id} action log line\nresult recorded\n`));
    const capturedAt = new Date(Date.parse(START) + (index + 1) * 60000).toISOString();
    return {
      ...templateStep,
      status: 'pass',
      actionId: `act-${id}`,
      action: templateStep.category === 'setup' ? 'manual check' : 'screen_look and approved tool action',
      result: required.outcome === 'refused' ? 'refused as required' : 'verified with before and after evidence',
      before: { observationId: `obs-${id}-before`, state: 'state before the action' },
      after: { observationId: `obs-${id}-after`, state: 'state after the action', proof: 'after-action UIA readback shows the expected window and control' },
      ...(required.requiresApproval ? { approval: { approvedBy: 'QA tester', approvedAt: capturedAt, decision: required.approvalDecision } } : {}),
      ...(required.requiresRestart ? { restart: { occurredAt: capturedAt, processEnded: true, recoveredIn: 'blocked' } } : {}),
      evidence: [
        { kind: 'screenshot', ...before, capturedAt, source: 'installed-app', redaction: REDACTION },
        { kind: 'screenshot', ...after, capturedAt, source: 'installed-app', redaction: REDACTION },
        { kind: 'log', ...log, capturedAt, source: 'installed-app' },
      ],
    };
  });
  const supplementalEvidenceAt = new Date(Date.parse(START) + 45 * 60000).toISOString();
  receipt.supplementalChecks = receipt.supplementalChecks.map((item: any) => {
    const shot = writeEvidence(dir, `evidence/${item.id}-after.png`, makePng());
    const log = writeEvidence(dir, `evidence/${item.id}.log`, Buffer.from(`Supplemental check ${item.id} action log\nresult recorded\n`));
    return {
      ...item,
      status: 'pass',
      result: 'refused or verified as required by the check',
      evidence: [
        { kind: 'screenshot', ...shot, capturedAt: supplementalEvidenceAt, source: 'installed-app', redaction: REDACTION },
        { kind: 'log', ...log, capturedAt: supplementalEvidenceAt, source: 'installed-app' },
      ],
    };
  });
  return { dir, receipt };
}

function errorsOf(result: { errors: string[] }): string {
  return result.errors.join('\n');
}

describe('Windows Agent Mode acceptance harness (F03)', () => {
  it('prints an empty 40-step template that is not accepted', () => {
    const template: any = buildTemplate();
    expect(template.steps).toHaveLength(40);
    expect(template.steps.map((s: any) => s.id)).toEqual(REQUIRED_STEPS.map((s: any) => s.id));
    expect(template.steps.every((s: any) => s.status === 'pending')).toBe(true);
    expect(template.steps.every((s: any) => s.evidence.length === 3 && s.evidence.every((e: any) => e.sha256 === ''))).toBe(true);
    expect(template.steps.every((s: any) => s.after.proof === '')).toBe(true);
    expect(template.steps.filter((s: any) => s.id !== 'W01' && s.id !== 'W02' && s.id !== 'W03').every((s: any) => s.evidence.filter((e: any) => e.kind === 'screenshot').every((e: any) => e.redaction.reviewed === false))).toBe(true);
    expect(template.supplementalChecks.map((s: any) => s.id)).toEqual(['S01', 'S02', 'S03']);
    const result = validateAcceptance(template, { root: os.tmpdir() });
    expect(result.ok).toBe(false);
    expect(errorsOf(result)).toMatch(/Step W01 is not complete/);
    const out = execFileSync(process.execPath, [cli, '--template'], { encoding: 'utf8' });
    const parsed = JSON.parse(out);
    expect(parsed.kind).toBe('windows-agent-acceptance');
    expect(parsed.steps).toHaveLength(40);
  });

  it('accepts a complete receipt only when every file, hash, approval and restart record is real', () => {
    const { dir, receipt } = makeRun();
    try {
      const result = validateAcceptance(receipt, { root: dir, commit: COMMIT });
      expect(result.errors).toEqual([]);
      expect(result.ok).toBe(true);
      expect(result.summary).toMatchObject({ stepsPassed: 40, stepsRequired: 40, filesChecked: true });
      const receiptPath = path.join(dir, 'receipt.json');
      fs.writeFileSync(receiptPath, JSON.stringify(receipt));
      const run = spawnSync(process.execPath, [cli, '--check', receiptPath, '--commit', COMMIT], { encoding: 'utf8' });
      expect(run.status).toBe(0);
      expect(run.stdout).toMatch(/^PASS: 40\/40 steps complete/);
      const wrongCommit = spawnSync(process.execPath, [cli, '--check', receiptPath, '--commit', 'c'.repeat(40)], { encoding: 'utf8' });
      expect(wrongCommit.status).toBe(1);
      expect(wrongCommit.stdout).toMatch(/does not match the checked commit/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses a missing post-state proof, an unreviewed screenshot and missing supplemental checks', () => {
    const { dir, receipt } = makeRun();
    try {
      receipt.steps[4].after.proof = '';
      expect(errorsOf(validateAcceptance(receipt, { root: dir }))).toMatch(/Step W05 needs after.proof/);
      receipt.steps[4].after.proof = 'readback shows the saved title';
      receipt.steps[4].evidence[0].redaction = { reviewed: false, containsSensitiveData: false, note: '' };
      expect(errorsOf(validateAcceptance(receipt, { root: dir }))).toMatch(/Step W05 evidence\[0\] redaction.reviewed must be true/);
      expect(errorsOf(validateAcceptance(receipt, { root: dir }))).toMatch(/Step W05 evidence\[0\] redaction.note/);
      receipt.steps[4].evidence[0].redaction = REDACTION;
      receipt.supplementalChecks = [];
      expect(errorsOf(validateAcceptance(receipt, { root: dir }))).toMatch(/supplementalChecks is required/);
      expect(errorsOf(validateAcceptance(receipt, { root: dir }))).toMatch(/Supplemental check S01 is missing/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails when a step is missing, pending or reuses an action id', () => {
    const { dir, receipt } = makeRun();
    try {
      receipt.steps[19].status = 'pending';
      const pending = validateAcceptance(receipt, { root: dir });
      expect(pending.ok).toBe(false);
      expect(errorsOf(pending)).toMatch(/Step W20 is not complete/);
      receipt.steps[19].status = 'pass';
      receipt.steps[9].actionId = receipt.steps[8].actionId;
      const duplicate = validateAcceptance(receipt, { root: dir });
      expect(errorsOf(duplicate)).toMatch(/Step W10 reuses actionId act-W09/);
      receipt.steps[9].actionId = 'act-W10';
      receipt.steps.pop();
      const missing = validateAcceptance(receipt, { root: dir });
      expect(errorsOf(missing)).toMatch(/Step W40 is missing/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses missing, altered, synthetic, blank or traversing evidence', () => {
    const { dir, receipt } = makeRun();
    try {
      fs.unlinkSync(path.join(dir, receipt.steps[4].evidence[0].path));
      expect(errorsOf(validateAcceptance(receipt, { root: dir }))).toMatch(/Step W05 evidence\[0\] file is missing/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    const altered = makeRun();
    try {
      fs.appendFileSync(path.join(altered.dir, altered.receipt.steps[4].evidence[2].path), 'more text\n');
      const result = validateAcceptance(altered.receipt, { root: altered.dir });
      expect(result.ok).toBe(false);
      expect(errorsOf(result)).toMatch(/Step W05 evidence\[2\] (size does not match|SHA-256 hash does not match)/);
    } finally {
      fs.rmSync(altered.dir, { recursive: true, force: true });
    }
    const synthetic = makeRun();
    try {
      synthetic.receipt.steps[5].evidence[0].source = 'synthetic';
      synthetic.receipt.steps[6].evidence[0].path = '../outside.png';
      synthetic.receipt.steps[7].evidence[0].sha256 = 'not-a-hash';
      const result = validateAcceptance(synthetic.receipt, { root: synthetic.dir });
      const text = errorsOf(result);
      expect(text).toMatch(/Step W06 evidence\[0\] must come from the installed app/);
      expect(text).toMatch(/Step W07 evidence\[0\] path must be a relative path/);
      expect(text).toMatch(/Step W08 evidence\[0\] needs a SHA-256 hash/);
    } finally {
      fs.rmSync(synthetic.dir, { recursive: true, force: true });
    }
    const blank = makeRun();
    try {
      const bad = path.join(blank.dir, 'evidence', 'W07-before.png');
      fs.writeFileSync(bad, Buffer.from('not an image'));
      const entry = blank.receipt.steps[6].evidence[0];
      entry.bytes = fs.statSync(bad).size;
      entry.sha256 = crypto.createHash('sha256').update(fs.readFileSync(bad)).digest('hex');
      const result = validateAcceptance(blank.receipt, { root: blank.dir });
      expect(result.ok).toBe(false);
      expect(errorsOf(result)).toMatch(/Step W07 evidence\[0\] is too small to be a real screenshot|not a PNG screenshot/);
    } finally {
      fs.rmSync(blank.dir, { recursive: true, force: true });
    }
  });

  it('fails on display, timing, approval and restart problems', () => {
    const { dir, receipt } = makeRun();
    try {
      receipt.machine.osName = 'Windows 10 Pro';
      receipt.machine.displays[1].scalePercent = 100;
      receipt.machine.displayCount = 3;
      receipt.startedAt = '2026-12-25T10:00:00.000Z';
      receipt.finishedAt = '2026-12-25T10:01:00.000Z';
      receipt.steps.find((s: any) => s.id === 'W18').approval.decision = 'approved';
      receipt.steps.find((s: any) => s.id === 'W09').approval = undefined;
      const restartStep = receipt.steps.find((s: any) => s.id === 'W38');
      restartStep.restart.processEnded = false;
      restartStep.restart.recoveredIn = 'running';
      const result = validateAcceptance(receipt, { root: dir });
      const text = errorsOf(result);
      expect(result.ok).toBe(false);
      expect(text).toMatch(/machine\.osName must identify Windows 11/);
      expect(text).toMatch(/at least two different scale percentages/);
      expect(text).toMatch(/machine\.displayCount must match/);
      expect(text).toMatch(/at least five minutes/);
      expect(text).toMatch(/Step W18 approval\.decision must be "denied"/);
      expect(text).toMatch(/Step W09 needs approval\.approvedBy/);
      expect(text).toMatch(/Step W38 needs restart\.processEnded = true/);
      expect(text).toMatch(/Step W38 restart\.recoveredIn must be paused, blocked or review/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads the PNG header size and rejects a tiny image', () => {
    expect(pngSize(makePng(1280, 720))).toEqual({ width: 1280, height: 720 });
    expect(pngSize(Buffer.from('nope'))).toBeNull();
  });
});
