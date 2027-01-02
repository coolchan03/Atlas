import {
  AgentRunSession, authorizeAgentAction, recheckWindow, resolveAgentOutcome, redactActivityText,
  snapshotAgentRun, restoreAgentRun, type AgentScope, type ObservedWindow,
} from '../../../src/windowsAgent/agentMode';

const scope: AgentScope = {
  projectId: 'p-invoices',
  folders: ['C:\\Users\\Sam\\Invoices'],
  files: ['C:\\Users\\Sam\\Invoices\\March.pdf'],
  applications: ['Ledger', 'Mail'],
};

const window: ObservedWindow = {
  application: 'Ledger', title: 'March invoices', targetId: 'win-1', focused: true, bounds: { x: 0, y: 0, width: 1200, height: 800 },
};

describe('Windows agent mode outcome, scope and observation checks', () => {
  it('turns a request into a scoped outcome and names missing or protected apps before starting', () => {
    const ok = resolveAgentOutcome({ request: 'Read the March invoices and make a sheet', scope, availableApplications: ['Ledger', 'Mail'], supportedApplications: ['Ledger', 'Mail'] });
    expect(ok).toEqual({ ok: true, outcome: 'Read the March invoices and make a sheet' });
    expect(resolveAgentOutcome({ request: '', scope }).reason).toMatch(/Type what you want/);
    expect(resolveAgentOutcome({ request: 'Do it', scope: { folders: [] } }).reason).toMatch(/Choose an authorized folder/);
    expect(resolveAgentOutcome({ request: 'Do it', scope, availableApplications: ['Mail'] }).reason).toMatch(/Ledger is not installed/);
    expect(resolveAgentOutcome({ request: 'Do it', scope: { ...scope, applications: ['Banking'] }, availableApplications: ['Banking'], supportedApplications: ['Ledger'] }).reason).toMatch(/protected or unsupported/);
    // A screen-only task for one chosen app needs no folder.
    expect(resolveAgentOutcome({ request: 'Open Notepad and type a note', scope: { folders: [], applications: ['Notepad'] }, availableApplications: ['Notepad'], supportedApplications: ['Notepad'] }))
      .toEqual({ ok: true, outcome: 'Open Notepad and type a note' });
    expect(resolveAgentOutcome({ request: 'Open it', scope: { folders: [] }, availableApplications: ['Notepad'] })).toMatchObject({ ok: false });
  });

  it('rechecks the window after focus changes, movement, ambiguity or protected surfaces', () => {
    expect(recheckWindow(undefined, window)).toEqual({ ok: true });
    expect(recheckWindow(window, { ...window })).toEqual({ ok: true });
    expect(recheckWindow(window, { ...window, focused: false }).reason).toMatch(/lost focus/);
    expect(recheckWindow(window, { ...window, ambiguous: true }).reason).toMatch(/ambiguous/);
    expect(recheckWindow(window, { ...window, protectedSurface: true }).reason).toMatch(/protected/);
    expect(recheckWindow(window, { ...window, bounds: { x: 100, y: 0, width: 1200, height: 800 } }).reason).toMatch(/layout changed/);
    expect(recheckWindow(window, { ...window, targetId: 'win-2' }).reason).toMatch(/window or its layout changed/);
  });

  it('authorizes only inside the scope and keeps high-impact actions behind explicit permission', () => {
    expect(authorizeAgentAction({ kind: 'read', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', description: 'read' }, scope).allowed).toBe(true);
    expect(authorizeAgentAction({ kind: 'create', application: 'Ledger', target: 'c:/users/sam/invoices/summary.xlsx', description: 'write' }, scope).allowed).toBe(true);
    expect(authorizeAgentAction({ kind: 'create', application: 'Ledger', target: 'C:\\Users\\Sam\\Desktop\\x.xlsx', description: 'write' }, scope)).toMatchObject({ allowed: false, requiresAuthorization: false });
    expect(authorizeAgentAction({ kind: 'edit', application: 'Browser', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', description: 'edit' }, scope).reason).toMatch(/outside the authorized applications/);
    for (const kind of ['delete', 'overwrite', 'send', 'purchase', 'publish'] as const) {
      const target = kind === 'send' ? 'C:\\Users\\Sam\\Invoices\\draft.eml' : 'C:\\Users\\Sam\\Invoices\\March.pdf';
      const denied = authorizeAgentAction({ kind, application: 'Mail', target, description: kind }, scope);
      expect(denied).toMatchObject({ allowed: false, requiresAuthorization: true });
      const allowed = authorizeAgentAction({ kind, application: 'Mail', target, description: kind }, { ...scope, allow: { [kind]: true } });
      expect(allowed).toMatchObject({ allowed: true, requiresAuthorization: true });
    }
    expect(authorizeAgentAction({ kind: 'delete', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\old.pdf', description: 'delete' }, { ...scope, allow: { delete: true } }).allowed).toBe(true);
    expect(authorizeAgentAction({ kind: 'read', application: 'Ledger', target: 'C:/Users/Sam/Invoices2/secret.pdf', description: 'read' }, scope).allowed).toBe(false);
  });

  it('allows a move only when the source and destination are both inside the authorized scope', () => {
    const inside = authorizeAgentAction({ kind: 'move', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', destination: 'C:\\Users\\Sam\\Invoices\\2026\\March.pdf', description: 'file March' }, scope);
    expect(inside).toEqual({ allowed: true, requiresAuthorization: false, reason: '' });
    expect(authorizeAgentAction({ kind: 'move', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', destination: 'C:\\Users\\Sam\\Desktop\\March.pdf', description: 'move out' }, scope))
      .toMatchObject({ allowed: false, requiresAuthorization: false, reason: expect.stringMatching(/destination .* outside the authorized folders/) });
    expect(authorizeAgentAction({ kind: 'move', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', description: 'no destination' }, scope))
      .toMatchObject({ allowed: false, reason: expect.stringMatching(/needs a destination/) });
    expect(authorizeAgentAction({ kind: 'move', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', destination: 'c:/users/sam/invoices/MARCH.pdf', description: 'same path' }, scope))
      .toMatchObject({ allowed: false, reason: expect.stringMatching(/same path/) });
    expect(authorizeAgentAction({ kind: 'move', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices', destination: 'C:\\Users\\Sam\\Invoices\\2026', description: 'move folder into itself' }, scope))
      .toMatchObject({ allowed: false, requiresAuthorization: false, reason: expect.stringMatching(/inside itself/) });
    expect(authorizeAgentAction({ kind: 'move', application: 'Browser', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', destination: 'C:\\Users\\Sam\\Invoices\\April.pdf', description: 'wrong app' }, scope).allowed).toBe(false);
    expect(authorizeAgentAction({ kind: 'move', application: 'Ledger', target: 'C:\\Users\\Sam\\Desktop\\March.pdf', destination: 'C:\\Users\\Sam\\Invoices\\March.pdf', description: 'source outside' }, scope).allowed).toBe(false);
  });

  it('checks both sides of a copy and lets an intentional window change be accepted with a fresh observation', async () => {
    expect(authorizeAgentAction({ kind: 'create', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\a.pdf', destination: 'C:\\Users\\Sam\\Invoices\\b.pdf', description: 'copy' }, scope).allowed).toBe(true);
    expect(authorizeAgentAction({ kind: 'create', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\a.pdf', destination: 'C:\\Users\\Sam\\Desktop\\b.pdf', description: 'copy out' }, scope))
      .toMatchObject({ allowed: false, requiresAuthorization: false, reason: expect.stringMatching(/destination .* outside the authorized folders/) });

    const session = AgentRunSession.start({ runId: 'run-window-change', request: 'Open a window', scope, availableApplications: ['Ledger', 'Mail'] });
    expect(session.observe(window).ok).toBe(true);
    // The next look after an action that deliberately changes the window is accepted as a fresh observation.
    const changed = { ...window, targetId: 'win-2', title: 'Second window' };
    expect(session.observe(changed, { acceptChange: true }).ok).toBe(true);
    expect(session.state.phase).toBe('running');

    // A paused run does not restart itself with a screen look, even on the same window.
    const pausedView = session.observe({ ...changed, targetId: 'win-3' });
    expect(pausedView.ok).toBe(false);
    expect(session.state.phase).toBe('paused');
    const afterPause = session.observe({ ...changed, targetId: 'win-3' }, { acceptChange: true });
    expect(afterPause.ok).toBe(false);
    expect(session.state.phase).toBe('paused');
    expect(afterPause.reason).toMatch(/paused|changed/i);
    const active = { ...changed, targetId: 'win-3' };
    expect(session.resumeAfterInspection({ window: active }).ok).toBe(true);

    // A failed run also stays failed and cannot restart itself with a look.
    expect(session.observe(active).ok).toBe(true);
    const failed = await session.runStep({ kind: 'create', application: 'Ledger', target: 'C:\\Users\\Sam\\Desktop\\evil.xlsx', description: 'Outside' }, async () => ({ detail: 'never' }));
    expect(failed.ok).toBe(false);
    expect(session.state.phase).toBe('failed');
    const lookAfterFail = session.observe(active, { acceptChange: true });
    expect(lookAfterFail.ok).toBe(false);
    expect(session.state.phase).toBe('failed');
  });

  it('redacts secrets from activity text', () => {
    expect(redactActivityText('Sent token=abc123 and password: hunter2 to the mail app')).toBe('Sent token=[removed] and password=[removed] to the mail app');
    expect(redactActivityText('normal text')).toBe('normal text');
  });
});

describe('Windows agent run session', () => {
  it('runs one bounded step at a time, saves checkpoints, pauses on a focus change and records redacted activity', async () => {
    const session = AgentRunSession.start({ runId: 'run-1', request: 'Read invoices', scope, availableApplications: ['Ledger', 'Mail'] });
    expect(session.state.phase).toBe('observing');
    // A step cannot run before the active window is observed.
    const tooEarly = await session.runStep({ kind: 'read', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', description: 'Read invoice' }, async () => ({ detail: 'should not run' }));
    expect(tooEarly.ok).toBe(false);
    expect(tooEarly.reason).toMatch(/Look at the active window/);
    expect(session.state.step).toBe(0);
    expect(session.observe(window).ok).toBe(true);
    expect(session.state.phase).toBe('running');
    let effects = 0;
    const first = await session.runStep({ kind: 'read', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', description: 'Read invoice', effectId: 'read-march' }, async () => {
      effects += 1;
      return { detail: 'Read total 1200. token=abc123', artifact: 'invoice-data' };
    });
    expect(first.ok).toBe(true);
    expect(effects).toBe(1);
    expect(session.state.step).toBe(1);
    expect(session.state.checkpoint).toMatchObject({ step: 1, completedEffectIds: ['read-march'], artifacts: ['invoice-data'] });
    expect(session.state.history.at(-1)).toMatchObject({ status: 'done', action: 'read' });
    expect(session.state.history.at(-1)?.detail).toContain('token=[removed]');
    expect(session.state.history.at(-1)?.detail).not.toContain('abc123');

    // An unexpected window change pauses the run; no step runs while paused.
    const moved = session.observe({ ...window, targetId: 'win-2' });
    expect(moved.ok).toBe(false);
    expect(session.state.phase).toBe('paused');
    const blocked = await session.runStep({ kind: 'create', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\summary.xlsx', description: 'Write sheet' }, async () => { effects += 1; return { detail: 'wrote' }; });
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toMatch(/paused/);
    expect(effects).toBe(1);

    // After inspection the run resumes, and the already completed read is never repeated even if asked again.
    expect(session.resumeAfterInspection({ window: { ...window, targetId: 'win-2' } }).ok).toBe(true);
    const replay = await session.runStep({ kind: 'read', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', description: 'Read again', effectId: 'read-march' }, async () => { effects += 1; return { detail: 'read again' }; });
    expect(replay.ok).toBe(false);
    expect(replay.reason).toMatch(/not repeated/);
    expect(effects).toBe(1);
    const second = await session.runStep({ kind: 'create', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\summary.xlsx', description: 'Write sheet', effectId: 'write-sheet' }, async () => {
      effects += 1;
      return { detail: 'Wrote summary.xlsx', artifact: 'summary.xlsx' };
    });
    expect(second.ok).toBe(true);
    const finished = session.finish('Summary sheet is ready.');
    expect(finished.phase).toBe('completed');
    // A completed run cannot be made live again by observing another window.
    expect(session.observe(window).ok).toBe(false);
    expect(session.state.phase).toBe('completed');
    expect(finished.checkpoint.artifacts).toEqual(['invoice-data', 'summary.xlsx']);
    expect(finished.history.at(-1)?.detail).toBe('Summary sheet is ready.');
  });

  it('stops at an unauthorized high-impact action, awaits authorization instead of sending, and never sends on resume without permission', async () => {
    const session = AgentRunSession.start({ runId: 'run-2', request: 'Draft the email', scope: { ...scope, allow: { send: false } }, availableApplications: ['Ledger', 'Mail'] });
    session.observe(window);
    let sends = 0;
    const send = await session.runStep({ kind: 'send', application: 'Mail', target: 'C:\\Users\\Sam\\Invoices\\draft.eml', description: 'Send email', effectId: 'send-1' }, async () => { sends += 1; return { detail: 'sent' }; });
    expect(send.ok).toBe(false);
    expect(send.reason).toMatch(/explicit permission/);
    expect(session.state.phase).toBe('awaiting-authorization');
    expect(sends).toBe(0);
    expect(session.state.checkpoint.completedEffectIds).toEqual([]);
    // Resume keeps the same scope decision, so the send still cannot run.
    const resumed = session.resumeAfterInspection({ window });
    expect(resumed.ok).toBe(true);
    const retry = await session.runStep({ kind: 'send', application: 'Mail', target: 'C:\\Users\\Sam\\Invoices\\draft.eml', description: 'Send email', effectId: 'send-1' }, async () => { sends += 1; return { detail: 'sent' }; });
    expect(retry.ok).toBe(false);
    expect(sends).toBe(0);
    expect(session.resumeAfterInspection({ window }).ok).toBe(true);
    expect(await session.runStep({ kind: 'create', application: 'Ledger', target: 'C:\\Users\\Sam\\AppData\\evil.xlsx', description: 'Outside scope' }, async () => { sends += 1; return { detail: 'bad' }; })).toMatchObject({ ok: false });
    expect(session.state.phase).toBe('failed');
    expect(sends).toBe(0);
  });

  it('restores a saved run after restart, inspects effects and never replays a completed send', async () => {
    const allowed: AgentScope = { ...scope, allow: { send: true } };
    const session = AgentRunSession.start({ runId: 'run-3', request: 'Send the invoice email', scope: allowed, availableApplications: ['Ledger', 'Mail'] });
    session.observe(window);
    let sends = 0;
    const send = await session.runStep({ kind: 'send', application: 'Mail', target: 'C:\\Users\\Sam\\Invoices\\draft.eml', description: 'Send email', effectId: 'send-invoice-march' }, async () => { sends += 1; return { detail: 'Sent to accounts@example.test' }; });
    expect(send.ok).toBe(true);
    expect(sends).toBe(1);
    session.pause('App closed.');
    const saved = snapshotAgentRun(session);
    const restored = restoreAgentRun(JSON.parse(JSON.stringify(saved)));
    expect(restored.state.phase).toBe('paused');
    expect(restored.state.checkpoint.completedEffectIds).toContain('send-invoice-march');
    expect(restored.resumeAfterInspection({ window, effectsSeen: ['send-invoice-march'] }).ok).toBe(true);
    const replay = await restored.runStep({ kind: 'send', application: 'Mail', target: 'C:\\Users\\Sam\\Invoices\\draft.eml', description: 'Send email', effectId: 'send-invoice-march' }, async () => { sends += 1; return { detail: 'sent twice' }; });
    expect(replay.ok).toBe(false);
    expect(replay.reason).toMatch(/already finished/);
    expect(sends).toBe(1);
    expect(restored.state.history.some((h) => h.status === 'authorized')).toBe(true);
  });

  it('runs a move step inside the scope, records the destination as its artifact and refuses one outside it', async () => {
    const session = AgentRunSession.start({ runId: 'run-4', request: 'Tidy the invoices', scope, availableApplications: ['Ledger', 'Mail'] });
    session.observe(window);
    const moved = await session.runStep(
      { kind: 'move', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', destination: 'C:\\Users\\Sam\\Invoices\\2026\\March.pdf', description: 'File March', effectId: 'move-march' },
      async () => ({ detail: 'Moved March.pdf into the 2026 folder', artifact: 'C:\\Users\\Sam\\Invoices\\2026\\March.pdf' }),
    );
    expect(moved.ok).toBe(true);
    expect(session.state.step).toBe(1);
    expect(session.state.checkpoint.completedEffectIds).toEqual(['move-march']);
    expect(session.state.checkpoint.artifacts).toEqual(['C:\\Users\\Sam\\Invoices\\2026\\March.pdf']);
    expect(session.state.history.at(-1)).toMatchObject({ action: 'move', status: 'done' });
    const blocked = await session.runStep(
      { kind: 'move', application: 'Ledger', target: 'C:\\Users\\Sam\\Invoices\\March.pdf', destination: 'C:\\Users\\Sam\\Desktop\\March.pdf', description: 'Move out' },
      async () => ({ detail: 'should not run' }),
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toMatch(/destination .* outside/);
    expect(session.state.step).toBe(1);
  });
});
