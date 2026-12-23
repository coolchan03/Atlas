/** Audit E11/H25: support reports carry a stable error ID and safe operating context, and never leave the device without consent. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SUPPORT_CONSENT_KEY, SUPPORT_JOURNAL_KEY, SUPPORT_JOURNAL_LIMIT, buildSupportReport, clearSupportErrors, errorId,
  exportSupportReport, getDiagnosticsConsent, pushSupportJournal, recentSupportErrors, recordSupportError,
  sanitizeSupportText, setDiagnosticsConsent, supportReportPreview, type SupportContext, type SupportJournalEntry,
} from '../../../src/services/diagnostics/supportReport';

const context: SupportContext = {
  appVersion: '0.0.601', build: '170', platform: 'Android', osVersion: '15', deviceModel: 'Pixel 8',
  model: 'Qwen 3 4B', backend: 'CPU', stage: 'run_checks', taskKind: 'coding',
  recentStages: ['planning', 'tool:coding_task', 'validation'],
};

beforeEach(async () => { await AsyncStorage.clear(); });

describe('support report content (audit E11/H25)', () => {
  it('gives the same error type the same ID even when values and addresses differ', () => {
    const a = new Error('Failed to fetch https://example.com/job/12 for sam@example.com at /storage/emulated/0/notes.txt (code 500)');
    const b = new Error('Failed to fetch https://other.org/job/99 for ann@test.org at /home/bob/work.txt (code 404)');
    const c = new TypeError('Failed to fetch something else (code 500)');
    expect(errorId(a)).toMatch(/^ATL-[0-9A-F]{8}$/);
    expect(errorId(a)).toBe(errorId(b));
    expect(errorId(a)).not.toBe(errorId(c));
    // A TypeError and a plain Error with the same text are different failures.
    expect(errorId(new Error('boom'))).not.toBe(errorId(new TypeError('boom')));
    // A string error and an Error with that text describe the same failure.
    expect(errorId('boom')).toBe(errorId(new Error('boom')));
  });

  it('builds a report with the error ID, stages, device and model, and masks secrets, emails, paths and long numbers', () => {
    const error = new Error('Request failed: Authorization: Bearer sk-secretvalue123456 for sam@example.com at /storage/emulated/0/notes.txt phone 07555123456');
    const report = buildSupportReport({
      error, what: 'Save backup', context: { ...context, recentStages: Array.from({ length: 20 }, (_, i) => `phase-${i}`) },
      recentActivity: ['tool: read_url /home/user/private.txt token=abc12345', 'x'.repeat(500)], at: Date.UTC(2026, 11, 23, 9, 30),
    });
    expect(report.id).toBe(errorId(error));
    expect(report.what).toBe('Save backup');
    expect(report.stages).toHaveLength(12);
    expect(report.stages[0]).toBe('phase-8');
    expect(report.activity[0]).not.toContain('/home/user');
    expect(report.activity[1].length).toBeLessThanOrEqual(200);
    const text = supportReportPreview(report);
    expect(text).toContain(`Atlantis support report ${report.id}`);
    expect(text).toContain('When: 2026-12-23T09:30:00.000Z');
    expect(text).toContain('App: 0.0.601 (build 170)');
    expect(text).toContain('Device: Android, 15, Pixel 8');
    expect(text).toContain('Model: Qwen 3 4B on CPU');
    expect(text).toContain('Stage: coding / run_checks');
    expect(text).toContain('Phases: phase-8 -> phase-9');
    expect(text).toContain('Privacy: no chat text, documents, file paths, emails or credentials are included.');
    expect(text).not.toContain('sk-secretvalue123456');
    expect(text).not.toContain('sam@example.com');
    expect(text).not.toContain('/storage/emulated');
    expect(text).not.toContain('07555123456');
    expect(report.message.length).toBeLessThanOrEqual(500);
    expect(report.context.platform).toBe('Android');
  });

  it('handles plain string errors and long or empty values safely', () => {
    const fromString = buildSupportReport({ error: 'network unreachable while talking to 10.0.0.4', what: 'Sync', context });
    expect(fromString.kind).toBe('offline');
    expect(fromString.text).toContain('Likely cause:');
    expect(fromString.message).toContain('10.0.0.4');
    expect(sanitizeSupportText('')).toBe('');
    expect(sanitizeSupportText('a\n\nb')).toBe('a b');
    const longReport = buildSupportReport({ error: new Error('y'.repeat(5000)), what: 'x'.repeat(500), context: { ...context, recentStages: undefined } });
    expect(longReport.text.length).toBeLessThan(2500);
    expect(longReport.stages).toEqual([]);
    expect(longReport.context.recentStages).toBeUndefined();
  });
});

describe('consent and local journal (audit E11/H25)', () => {
  it('keeps sharing off until the person turns it on, and always allows a local preview', async () => {
    const report = buildSupportReport({ error: new Error('disk full'), what: 'Export', context });
    expect(await getDiagnosticsConsent()).toBe(false);
    expect(supportReportPreview(report)).toContain(report.id);
    await expect(exportSupportReport(report)).rejects.toThrow(/Support reports are off/);
    await expect(exportSupportReport(report, { consent: false })).rejects.toThrow(/Support reports are off/);
    expect(await exportSupportReport(report, { consent: true })).toBe(report.text);

    await setDiagnosticsConsent(true);
    expect(await getDiagnosticsConsent()).toBe(true);
    expect(await AsyncStorage.getItem(SUPPORT_CONSENT_KEY)).toBe('yes');
    expect(await exportSupportReport(report)).toContain(report.id);

    await setDiagnosticsConsent(false);
    expect(await getDiagnosticsConsent()).toBe(false);
    expect(await AsyncStorage.getItem(SUPPORT_CONSENT_KEY)).toBeNull();
    await expect(exportSupportReport(report)).rejects.toThrow(/Support reports are off/);
  });

  it('records only sanitized entries in a capped local journal and clears them on request', async () => {
    for (let i = 0; i < SUPPORT_JOURNAL_LIMIT + 5; i += 1) {
      await recordSupportError({
        error: new Error(`network failed for sam@example.com token=topsecret${i} at /home/sam/file${i}.txt`),
        what: `Task ${i}`, context: { ...context, stage: `stage-${i}` }, at: 1_000 + i,
      });
    }
    const entries = await recentSupportErrors();
    expect(entries).toHaveLength(SUPPORT_JOURNAL_LIMIT);
    expect(entries[0].what).toBe(`Task ${SUPPORT_JOURNAL_LIMIT + 4}`);
    expect(entries[0].at).toBe(1_000 + SUPPORT_JOURNAL_LIMIT + 4);
    expect(entries[0].message).not.toContain('sam@example.com');
    expect(entries[0].message).not.toContain('topsecret');
    expect(entries[0].message).not.toContain('/home/sam');
    expect(entries[0]).toMatchObject({ platform: 'Android', appVersion: '0.0.601', stage: `stage-${SUPPORT_JOURNAL_LIMIT + 4}` });
    expect(JSON.stringify(entries)).not.toContain('Pixel 8');
    expect(JSON.stringify(entries)).not.toContain('recentStages');

    await clearSupportErrors();
    expect(await recentSupportErrors()).toEqual([]);
    expect(await AsyncStorage.getItem(SUPPORT_JOURNAL_KEY)).toBeNull();
  });

  it('survives a damaged journal without breaking the failing task', async () => {
    await AsyncStorage.setItem(SUPPORT_JOURNAL_KEY, '{bad json');
    expect(await recentSupportErrors()).toEqual([]);
    const report = await recordSupportError({ error: new Error('write failed'), what: 'Save', context });
    expect(report.id).toMatch(/^ATL-/);
    expect(await recentSupportErrors()).toHaveLength(1);
  });

  it('caps the journal with a pure helper', () => {
    const make = (id: string): SupportJournalEntry => ({ id, at: 1, what: 'w', kind: 'unknown', message: 'm', platform: 'web', appVersion: '1' });
    let list: SupportJournalEntry[] = [];
    for (let i = 0; i < SUPPORT_JOURNAL_LIMIT + 3; i += 1) list = pushSupportJournal(list, make(`e${i}`));
    expect(list).toHaveLength(SUPPORT_JOURNAL_LIMIT);
    expect(list[0].id).toBe(`e${SUPPORT_JOURNAL_LIMIT + 2}`);
  });
});
