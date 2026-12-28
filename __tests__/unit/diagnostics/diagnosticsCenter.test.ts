import { buildDiagnosticsSnapshot, diagnosticStatusLabel, formatDiagnosticsPreview, type DiagnosticsFacts } from '../../../src/diagnostics/diagnosticsCenter';

const facts = (over: Partial<DiagnosticsFacts> = {}): DiagnosticsFacts => ({
  target: 'windows',
  checkedAt: '2026-12-27T12:00:00.000Z',
  lastSuccessfulCheck: '2026-12-26T10:00:00.000Z',
  model: { loaded: true, name: 'Tiny model', engine: 'llama' },
  tools: { ready: 8, needsSetup: 1, unsupported: 1 },
  storage: { freeBytes: 4 * 1024 ** 3, probeOk: true },
  database: { open: false, integrityOk: null },
  memory: { usedMB: 120, limitMB: 512 },
  exportCheck: { writable: true },
  recentFailures: [],
  ...over,
});

describe('diagnostics center', () => {
  it('reports each planned section with a real status', () => {
    const snapshot = buildDiagnosticsSnapshot(facts());
    expect(snapshot.sections.map((s) => s.id)).toEqual(['engines', 'tools', 'storage', 'database', 'memory', 'export', 'failures']);
    const byId = Object.fromEntries(snapshot.sections.map((s) => [s.id, s]));
    expect(byId.engines).toMatchObject({ status: 'ok', detail: 'Tiny model (llama)' });
    expect(byId.tools.status).toBe('warning');
    expect(byId.storage).toMatchObject({ status: 'ok' });
    expect(byId.database.status).toBe('unknown');
    expect(byId.memory).toMatchObject({ status: 'ok' });
    expect(byId.export.status).toBe('ok');
    expect(byId.failures.status).toBe('ok');
    expect(snapshot.lastSuccessfulCheck).toBe('2026-12-26T10:00:00.000Z');
    expect(diagnosticStatusLabel('unknown')).toBe('Not checked');
  });

  it('marks missing facts as not checked instead of ready', () => {
    const snapshot = buildDiagnosticsSnapshot(facts({
      model: { loaded: false }, tools: { ready: 0, needsSetup: 0, unsupported: 0 },
      storage: { freeBytes: null, probeOk: null }, memory: { usedMB: null, limitMB: null },
      exportCheck: { writable: null }, database: { open: true, integrityOk: null },
    }));
    const byId = Object.fromEntries(snapshot.sections.map((s) => [s.id, s]));
    expect(byId.engines.status).toBe('warning');
    expect(byId.tools.status).toBe('unknown');
    expect(byId.storage.status).toBe('unknown');
    expect(byId.database.status).toBe('unknown');
    expect(byId.memory.status).toBe('unknown');
    expect(byId.export.status).toBe('unknown');
  });

  it('flags failed storage and database checks', () => {
    const snapshot = buildDiagnosticsSnapshot(facts({
      storage: { freeBytes: 100, probeOk: false },
      database: { open: true, integrityOk: false },
      recentFailures: ['Step: model load. Error code: load-oom. Out of memory.'],
    }));
    const byId = Object.fromEntries(snapshot.sections.map((s) => [s.id, s]));
    expect(byId.storage.status).toBe('fail');
    expect(byId.database.status).toBe('fail');
    expect(byId.failures.status).toBe('warning');
    expect(byId.failures.detail).toContain('load-oom');
  });

  it('formats a redacted preview with build, step and error code but no secrets or paths', () => {
    const snapshot = buildDiagnosticsSnapshot(facts({
      storage: { freeBytes: 100, probeOk: false },
      recentFailures: ['token: sk-secret12345678 at /Users/alice/Documents/notes.txt'],
    }));
    const preview = formatDiagnosticsPreview(snapshot, ['Source commit: abc123', 'Version: 2.0.0']);
    expect(preview).toContain('Step: Settings > Diagnostics');
    expect(preview).toContain('Error code: diagnostics-storage');
    expect(preview).toContain('Build: Source commit: abc123');
    expect(preview).toContain('Storage: Failed');
    expect(preview).not.toContain('sk-secret12345678');
    expect(preview).not.toContain('/Users/alice');
    expect(preview).not.toContain('token: sk-');
  });

  it('uses no error code when every section is OK', () => {
    const preview = formatDiagnosticsPreview(buildDiagnosticsSnapshot(facts({
      tools: { ready: 9, needsSetup: 0, unsupported: 0 },
      database: { open: true, integrityOk: true },
    })), ['Source commit: abc123']);
    expect(preview).toContain('Error code: none');
  });
});
