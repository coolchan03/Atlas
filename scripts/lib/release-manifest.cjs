'use strict';
/**
 * Release manifest and channel rules (audit H26).
 *
 * One manifest describes a build: channel (stable, preview or developer), version, branch, exact commit, changelog,
 * known issues, migrations and whether each was tested, tested devices with honest results, check results and rollback
 * notes. Validation refuses a stable manifest that has no passing device test, an untested migration, a failed check,
 * no rollback notes, or a "device tests pass" claim with no passing device entry. Nothing here marks a test as passed;
 * callers must supply real results.
 */

const CHANNELS = {
  stable: {
    id: 'stable', label: 'Stable', description: 'A release for everyone. Needs passing checks, at least one passing device test, tested migrations and rollback notes.',
    requiresTestedDevices: true, requiresRollback: true, requiresPassingChecks: true, requiresChangelog: true, allowsFailedDevices: false,
  },
  preview: {
    id: 'preview', label: 'Preview', description: 'A release candidate for testing. Needs a branch, commit and changelog; missing checks and rollback notes are warnings.',
    requiresTestedDevices: false, requiresRollback: false, requiresPassingChecks: false, requiresChangelog: true, allowsFailedDevices: true,
  },
  developer: {
    id: 'developer', label: 'Developer', description: 'A local or internal build. Only identity fields are required; every missing evidence field is a warning.',
    requiresTestedDevices: false, requiresRollback: false, requiresPassingChecks: false, requiresChangelog: false, allowsFailedDevices: true,
  },
};

const CHECK_NAMES = ['typecheck', 'lint', 'unitTests', 'integrationTests', 'deviceTests'];
const CHECK_STATUS = ['pass', 'fail', 'not-run'];
const DEVICE_PLATFORMS = ['android', 'ios', 'windows', 'web'];
const DEVICE_RESULTS = ['pass', 'fail', 'not-run'];
const VERSION = /^\d+\.\d+(?:\.\d+)?(?:[-+][0-9A-Za-z.-]+)?$/;
const COMMIT = /^[0-9a-f]{7,40}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const strings = (list) => (Array.isArray(list) ? list.map(text).filter(Boolean) : []);

/** The rules for one channel; unknown channel names return null so validation can report them. */
const channelRules = (channel) => CHANNELS[channel] || null;

/** Tidies a manifest without inventing evidence: missing items become empty and checks default to "not-run". */
function buildReleaseManifest(input) {
  if (!input || typeof input !== 'object') throw new TypeError('A release manifest must be an object.');
  const raw = input;
  const checksIn = raw.checks && typeof raw.checks === 'object' ? raw.checks : {};
  const checks = {};
  for (const name of CHECK_NAMES) {
    const status = text(checksIn[name]);
    checks[name] = CHECK_STATUS.includes(status) ? status : 'not-run';
  }
  const migrations = (Array.isArray(raw.migrations) ? raw.migrations : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({ id: text(item.id), description: text(item.description), tested: item.tested === true }));
  const testedDevices = (Array.isArray(raw.testedDevices) ? raw.testedDevices : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      platform: text(item.platform).toLowerCase(), device: text(item.device), os: text(item.os),
      model: text(item.model), result: text(item.result).toLowerCase(), notes: text(item.notes),
      scenario: text(item.scenario), logs: text(item.logs), screenshots: [...new Set(strings(item.screenshots))],
    }));
  const rollbackIn = raw.rollback && typeof raw.rollback === 'object' ? raw.rollback : {};
  const buildText = typeof raw.build === 'number' && Number.isFinite(raw.build) ? String(raw.build) : text(raw.build);
  return {
    version: text(raw.version),
    build: buildText || null,
    channel: text(raw.channel).toLowerCase(),
    platform: text(raw.platform).toLowerCase(),
    commit: text(raw.commit).toLowerCase(),
    branch: text(raw.branch),
    builtAt: text(raw.builtAt),
    workflow: text(raw.workflow),
    runUrl: text(raw.runUrl),
    changelog: [...new Set(strings(raw.changelog))],
    knownIssues: [...new Set(strings(raw.knownIssues))],
    migrations,
    testedDevices,
    checks,
    rollback: { artifacts: [...new Set(strings(rollbackIn.artifacts))], notes: text(rollbackIn.notes) },
  };
}

function checkIdentity(ctx) {
  const m = ctx.m;
  if (!VERSION.test(m.version || '')) ctx.errors.push('The version must look like 0.610 or 0.610-beta.1.');
  if (!ctx.rules) ctx.errors.push(`Unknown channel "${m.channel || ''}". Use stable, preview or developer.`);
  if (!COMMIT.test(m.commit || '')) ctx.errors.push('The commit must be a 7 to 40 character hexadecimal commit id.');
  if (!m.branch) ctx.errors.push('The branch name is required.');
  if (!ISO_DATE.test(m.builtAt || '') || Number.isNaN(Date.parse(m.builtAt || ''))) ctx.errors.push('builtAt must be a real ISO date or date-time.');
  if (!m.checks || CHECK_NAMES.some((name) => !CHECK_STATUS.includes(m.checks[name]))) ctx.errors.push('Every check (typecheck, lint, unitTests, integrationTests, deviceTests) must be pass, fail or not-run.');
}

function checkDeviceEntries(ctx, devices) {
  for (const [index, device] of devices.entries()) {
    const where = `Tested device ${index + 1}`;
    if (!DEVICE_PLATFORMS.includes(device.platform)) ctx.errors.push(`${where}: platform must be android, ios, windows or web.`);
    if (!device.device) ctx.errors.push(`${where}: a device or browser name is required.`);
    if (!DEVICE_RESULTS.includes(device.result)) ctx.errors.push(`${where}: result must be pass, fail or not-run.`);
  }
}

function checkChannelDeviceRules(ctx, devices) {
  const passing = devices.filter((device) => device.result === 'pass');
  const failing = devices.filter((device) => device.result === 'fail');
  const checks = ctx.m.checks || {};
  if (checks.deviceTests === 'pass' && passing.length === 0) ctx.errors.push('Device tests are marked pass, but there is no tested device entry with result "pass".');
  if (checks.deviceTests === 'pass' && failing.length > 0) ctx.errors.push('Device tests are marked pass, but a tested device entry has result "fail".');
  if (checks.deviceTests === 'fail' && failing.length === 0) ctx.warnings.push('Device tests are marked fail, but no tested device has result "fail".');
  const rules = ctx.rules;
  if (!rules) return;
  if (!rules.requiresTestedDevices) {
    if (devices.length === 0) ctx.warnings.push(`No tested devices are recorded. ${rules.label} builds can ship without device results only if the notes say so.`);
    return;
  }
  if (devices.length === 0) ctx.errors.push(`${rules.label} builds need at least one tested device.`);
  if (passing.length === 0 && devices.length > 0) ctx.errors.push(`${rules.label} builds need at least one tested device with result "pass".`);
  if (!rules.allowsFailedDevices && failing.length > 0) ctx.errors.push(`${rules.label} builds cannot include a tested device with result "fail".`);
}

function checkTestedDevices(ctx) {
  const devices = Array.isArray(ctx.m.testedDevices) ? ctx.m.testedDevices : [];
  checkDeviceEntries(ctx, devices);
  checkChannelDeviceRules(ctx, devices);
}

function checkMigrations(ctx) {
  const migrations = Array.isArray(ctx.m.migrations) ? ctx.m.migrations : [];
  for (const [index, migration] of migrations.entries()) {
    const where = `Migration ${index + 1}`;
    if (!migration.id || !migration.description) ctx.errors.push(`${where}: an id and description are required.`);
    if (typeof migration.tested !== 'boolean') ctx.errors.push(`${where}: "tested" must be true or false.`);
  }
  const untested = migrations.filter((migration) => migration.tested !== true);
  if (untested.length > 0) ctx.warnings.push(`${untested.length} migration(s) are not marked as tested.`);
  if (ctx.rules && ctx.rules.requiresTestedDevices && untested.length > 0) ctx.errors.push('Every migration must be marked tested for a stable build.');
}

function checkChangeAndChecks(ctx) {
  const rules = ctx.rules;
  const m = ctx.m;
  const checks = m.checks || {};
  if (rules && rules.requiresChangelog && (!m.changelog || m.changelog.length === 0)) {
    (m.channel === 'stable' ? ctx.errors : ctx.warnings).push('The changelog is empty. List what changed in this build.');
  }
  if (rules && rules.requiresPassingChecks) {
    for (const name of CHECK_NAMES) if (checks[name] !== 'pass') ctx.errors.push(`Check "${name}" must be pass for ${rules.label} builds.`);
    return;
  }
  if (!rules) return;
  for (const name of CHECK_NAMES) {
    if (checks[name] === 'fail') ctx.warnings.push(`Check "${name}" failed for this build.`);
    if (checks[name] === 'not-run') ctx.warnings.push(`Check "${name}" was not run for this build.`);
  }
}

function checkRollbackAndIssues(ctx) {
  const rules = ctx.rules;
  const m = ctx.m;
  const missingRollback = !m.rollback || !m.rollback.notes;
  if (rules && rules.requiresRollback && missingRollback) ctx.errors.push(`${rules.label} builds need rollback notes that say how to go back.`);
  else if (missingRollback) ctx.warnings.push('No rollback notes are recorded.');
  if (!m.rollback || m.rollback.artifacts.length === 0) ctx.warnings.push('No rollback artifacts are listed.');
  if (m.knownIssues && m.knownIssues.length === 0) ctx.warnings.push('Known issues is empty. State "None known" in the release notes if that is true.');
}

/** Validates a built manifest. Returns plain errors that block a channel and warnings that should be shown in release notes. */
function validateReleaseManifest(manifest) {
  const m = manifest || {};
  const ctx = { m, rules: channelRules(m.channel), errors: [], warnings: [] };
  checkIdentity(ctx);
  checkTestedDevices(ctx);
  checkMigrations(ctx);
  checkChangeAndChecks(ctx);
  checkRollbackAndIssues(ctx);
  return { ok: ctx.errors.length === 0, errors: ctx.errors, warnings: ctx.warnings };
}

const statusMark = (value) => (value === 'pass' ? 'pass' : value === 'fail' ? 'FAIL' : 'not run');

const bulletList = (items, emptyLine) => (items.length === 0 ? [`- ${emptyLine}`] : items.map((item) => `- ${item}`));

function formatDeviceTable(devices) {
  if (devices.length === 0) return ['- No device tests recorded.'];
  const rows = devices.map((device) => `| ${device.platform} | ${device.device} | ${device.os || '-'} | ${device.model || '-'} | ${statusMark(device.result)} | ${device.notes || '-'} |`);
  return ['| Platform | Device | OS | Model | Result | Notes |', '| --- | --- | --- | --- | --- | --- |', ...rows];
}

function formatSmokeMatrix(devices) {
  const recorded = (Array.isArray(devices) ? devices : []).filter((device) => device.scenario || device.logs || device.screenshots.length > 0);
  if (recorded.length === 0) return [];
  const lines = ['### Smoke matrix', ''];
  for (const device of recorded) {
    const evidence = [];
    if (device.logs) evidence.push(`logs: ${device.logs}`);
    if (device.screenshots.length > 0) evidence.push(`screenshots: ${device.screenshots.join(', ')}`);
    lines.push(`- ${device.platform} / ${device.device}: ${device.scenario || 'scenario not named'}${evidence.length ? ` (${evidence.join('; ')})` : ''}`);
  }
  return lines;
}

function formatMigrationList(migrations) {
  if (migrations.length === 0) return ['- No data migration.'];
  return migrations.map((migration) => `- ${migration.id}: ${migration.description} (tested: ${migration.tested ? 'yes' : 'no'})`);
}

/** Release notes (also the changelog section) for one manifest. Only recorded results are shown. */
function formatReleaseNotes(manifest) {
  const rules = channelRules(manifest.channel);
  const build = manifest.build ? ` (build ${manifest.build})` : '';
  const commit = manifest.commit ? manifest.commit.slice(0, 12) : 'unknown commit';
  const lines = [
    `## ${manifest.version}${build} - ${rules ? rules.label : manifest.channel || 'Unknown channel'}`, '',
    `Built: ${manifest.builtAt || 'not recorded'}`,
    `Source: ${manifest.branch || 'unknown branch'} at ${commit}`,
    `Platform: ${manifest.platform || 'not recorded'}${manifest.workflow ? `; workflow: ${manifest.workflow}` : ''}${manifest.runUrl ? `; run: ${manifest.runUrl}` : ''}`, '',
    '### Changes', '', ...bulletList(manifest.changelog, 'No changelog entries were recorded.'), '',
    '### Known issues', '', ...bulletList(manifest.knownIssues, 'None listed.'), '',
    '### Migrations', '', ...formatMigrationList(manifest.migrations), '',
    '### Checks', '', ...CHECK_NAMES.map((name) => `- ${name}: ${statusMark(manifest.checks[name])}`), '',
    '### Tested devices', '', ...formatDeviceTable(manifest.testedDevices), '',
    ...formatSmokeMatrix(manifest.testedDevices), '',
    '### Rollback', '', manifest.rollback.notes ? manifest.rollback.notes : 'No rollback notes were recorded.',
  ];
  if (manifest.rollback.artifacts.length > 0) lines.push('', `Rollback artifacts: ${manifest.rollback.artifacts.join(', ')}`);
  return lines.join('\n');
}

module.exports = {
  CHANNELS, CHECK_NAMES, CHECK_STATUS, DEVICE_PLATFORMS, DEVICE_RESULTS,
  channelRules, buildReleaseManifest, validateReleaseManifest, formatReleaseNotes,
};
