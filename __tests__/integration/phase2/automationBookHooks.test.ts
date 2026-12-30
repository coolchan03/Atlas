/**
 * Phase 2.0 integrated checks with real stores: event catalog, webhook rules, deduplication, bounded retries,
 * recovery, redaction, disable-all, inbound signatures, and a verified-book export hook that backs up the PDF exactly
 * once per export. Incognito/private content never reaches hooks, history or external logs. Also checks Connections
 * manager search, API connector preview safety and Windows-only local API rules through the real catalog.
 */
import { freezeManuscript } from '../../../src/book/manuscript';
import { typesetBookPdf, validateTypesetPdf } from '../../../src/book/bookTypeset';
import { makeEvent, redactEventPayload, eventSummary, type EventEnvelope } from '../../../src/extensions/eventCatalog';
import { useWebhookStore, normalizeWebhookRule } from '../../../src/extensions/webhookStore';
import {
  runWebhookEvent, recoverFailedWebhook, dryRunWebhookEvent, verifyInboundWebhook,
} from '../../../src/extensions/webhookRunner';
import { buildConnectionsManager, searchConnectionActions } from '../../../src/hubs/connectionsManager';
import { connectorFromTemplate, previewApiAction, importOpenApi, localApiAllowed } from '../../../src/integrations/apiConnectors';
import { sha256 } from 'js-sha256';
import { testPdfFonts } from '../../helpers/pdfFonts';

function resetStore(): void {
  useWebhookStore.setState({ rules: [], history: [], failed: [], seenIds: {}, disabledAll: false });
}

const book = freezeManuscript({
  title: 'Verified Book',
  chapters: [
    { title: 'One', paragraphs: ['Mara opened the ledger.'] },
    { title: 'Two', paragraphs: ['Mara closed the ledger and left the harbor.'] },
  ],
});

beforeEach(resetStore);

describe('Phase 2.0/2.2 webhooks, events, hooks and verified book delivery', () => {
  it('a verified PDF export backs up the book file exactly once even when the same event is delivered twice', async () => {
    const typed = await typesetBookPdf({ manuscript: book, brief: { genre: 'fiction' }, fonts: testPdfFonts });
    const validation = await validateTypesetPdf({ bytes: typed.bytes, manuscript: book, brief: { genre: 'fiction' }, expected: typed.layout });
    expect(validation.ok).toBe(true);
    const writes: Array<{ path: string; bytes: number }> = [];
    const rule = useWebhookStore.getState().addRule(normalizeWebhookRule({
      name: 'Backup verified export', event: 'export.validated',
      conditions: [{ field: 'format', equals: 'pdf' }, { field: 'valid', equals: true }],
      action: { kind: 'command', command: 'copy-verified-book' }, retryLimit: 2,
    }));
    const event = makeEvent({
      id: 'export-1', name: 'export.validated', runId: 'book-run-1', projectId: 'book-1', origin: 'book',
      payload: { format: 'pdf', valid: validation.ok, pages: validation.pageCount, path: '/out/Verified Book.pdf', token: 'hooks-secret' },
    });
    const runAction = jest.fn(async (seenRule: typeof rule) => {
      expect(seenRule.id).toBe(rule.id);
      expect(seenRule.action.command).toBe('copy-verified-book');
      writes.push({ path: '/backups/Verified Book.pdf', bytes: typed.bytes.length });
      return { ok: true };
    });
    const first = await runWebhookEvent(event, { runAction, retryDelayMs: 0, now: 1000 });
    expect(first).toMatchObject({ duplicate: false, matched: 1 });
    expect(first.ran[0]).toMatchObject({ status: 'passed', attempts: 1, eventId: 'export-1', eventName: 'export.validated' });
    expect(writes).toHaveLength(1);
    const second = await runWebhookEvent(event, { runAction, retryDelayMs: 0, now: 1001 });
    expect(second.duplicate).toBe(true);
    expect(writes).toHaveLength(1);
    expect(runAction).toHaveBeenCalledTimes(1);
    const history = useWebhookStore.getState().history.filter((entry) => entry.eventId === 'export-1');
    expect(history).toHaveLength(1);
    expect(JSON.stringify(history)).not.toContain('hooks-secret');
    expect(history[0].note).toBeUndefined();
    // Validation failure does not match the rule.
    const invalid = makeEvent({ id: 'export-2', name: 'export.validated', runId: 'book-run-1', projectId: 'book-1', origin: 'book', payload: { format: 'pdf', valid: false } });
    const skipped = await runWebhookEvent(invalid, { runAction, now: 2000 });
    expect(skipped.matched).toBe(0);
    expect(writes).toHaveLength(1);
  });

  it('retries a failed backup within the limit, saves the failed event once, then recovers only the failed rule', async () => {
    const firstRule = useWebhookStore.getState().addRule({ name: 'First backup', event: 'export.validated', action: { kind: 'command', command: 'backup-a' } });
    const secondRule = useWebhookStore.getState().addRule({ name: 'Second backup', event: 'export.validated', action: { kind: 'command', command: 'backup-b' }, retryLimit: 2 });
    const event = makeEvent({ id: 'export-fail', name: 'export.validated', runId: 'r1', projectId: 'book-1', origin: 'book', payload: { format: 'pdf', valid: true } });
    const calls: string[] = [];
    const runAction = jest.fn(async (rule: typeof firstRule) => {
      calls.push(rule.id);
      if (rule.id === secondRule.id) return calls.filter((id) => id === secondRule.id).length <= 3 ? { ok: false, note: 'Disk busy.' } : { ok: true };
      return { ok: true };
    });
    const result = await runWebhookEvent(event, { runAction, retryDelayMs: 0 });
    expect(result.ran.find((h) => h.ruleId === secondRule.id)).toMatchObject({ status: 'failed', attempts: 3 });
    expect(result.ran.find((h) => h.ruleId === firstRule.id)).toMatchObject({ status: 'passed', attempts: 1 });
    expect(useWebhookStore.getState().failed).toHaveLength(1);
    expect(useWebhookStore.getState().failed[0].ruleIds).toEqual([secondRule.id]);
    runAction.mockClear();
    runAction.mockResolvedValue({ ok: true });
    const recovered = await recoverFailedWebhook('export-fail', { runAction, retryDelayMs: 0 });
    expect(recovered.matched).toBe(1);
    expect(recovered.ran.map((h) => h.ruleId)).toEqual([secondRule.id]);
    expect(useWebhookStore.getState().failed).toEqual([]);
    expect(runAction).toHaveBeenCalledTimes(1);
    expect(useWebhookStore.getState().history.filter((h) => h.eventId === 'export-fail' && h.ruleId === firstRule.id)).toHaveLength(1);
  });

  it('private/incognito content is refused by hooks and never written to previews, history or external logs', async () => {
    expect(() => makeEvent({ id: 'p1', name: 'message.sent', runId: 'r1', origin: 'composer', private: true, payload: { chars: 3 } })).toThrow(/Private/);
    expect(() => makeEvent({ id: 'p1', name: 'message.sent', runId: 'r1', origin: 'composer', payload: { private: true, text: 'secret' } })).toThrow(/Private/);
    const rule = useWebhookStore.getState().addRule({ name: 'Outbound', event: 'message.sent', action: { kind: 'http', url: 'https://hooks.example/out' }, outboundOptIn: true });
    expect(rule.outboundOptIn).toBe(true);
    const runAction = jest.fn(async () => ({ ok: true }));
    const invalid = { ...makeEvent({ id: 'p2', name: 'message.sent', runId: 'r1', origin: 'composer', payload: { chars: 3 } }), private: true } as EventEnvelope;
    const blocked = await runWebhookEvent(invalid, { runAction });
    expect(blocked.blocked).toMatch(/Private/);
    expect(blocked.ran).toEqual([]);
    expect(runAction).not.toHaveBeenCalled();
    expect(useWebhookStore.getState().history).toEqual([]);
    const publicEvent = makeEvent({
      id: 'p3', name: 'message.sent', runId: 'r1', origin: 'composer',
      payload: { chars: 12, token: 'abc-secret', text: 'the whole private draft', nested: { password: 'hunter2', safe: 'ok' } },
    });
    const dry = dryRunWebhookEvent(publicEvent);
    expect(dry.ok).toBe(true);
    expect(dry.matchedRules.map((r) => r.id)).toEqual([rule.id]);
    const preview = JSON.stringify(dry.preview);
    expect(preview).not.toContain('abc-secret');
    expect(preview).not.toContain('the whole private draft');
    expect(preview).not.toContain('hunter2');
    expect(dry.preview?.payload).toEqual({ chars: 12, token: '[removed secret]', text: '[removed private text]', nested: { password: '[removed secret]', safe: 'ok' } });
    expect(redactEventPayload({ headers: { authorization: 'Bearer zzz' }, result: { content: 'draft' } })).toEqual({ headers: { authorization: '[removed secret]' }, result: { content: '[removed private text]' } });
    expect(useWebhookStore.getState().history).toEqual([]);
    const summary = eventSummary(publicEvent);
    expect(JSON.stringify(summary)).not.toMatch(/abc-secret|private draft/);
    // Outbound HTTP stays blocked until the rule opts in, even if a rule is built without the flag.
    const noOptIn = useWebhookStore.getState().addRule({ name: 'No opt-in', event: 'message.sent', action: { kind: 'http', url: 'https://hooks.example/out' } });
    expect(noOptIn.outboundOptIn).toBe(false);
    const blockedHttp = await runWebhookEvent(makeEvent({ id: 'p4', name: 'message.sent', runId: 'r1', origin: 'composer', payload: { chars: 1 } }), { runAction, now: 5000 });
    expect(blockedHttp.ran.find((h) => h.ruleId === noOptIn.id)).toMatchObject({ status: 'failed', attempts: 1 });
    expect(blockedHttp.ran.find((h) => h.ruleId === noOptIn.id)?.note).toMatch(/outbound permission/);
    expect(runAction).toHaveBeenCalledTimes(1); // only the opted-in rule ran
  });

  it('disable-all stops every rule, and recovery stays available after re-enabling', async () => {
    const rule = useWebhookStore.getState().addRule({ name: 'Scheduled job', event: 'schedule.triggered', action: { kind: 'command', command: 'run-job' } });
    const event = makeEvent({ id: 'sched-1', name: 'schedule.triggered', runId: 'r-s', origin: 'schedule', payload: { jobId: 'j1' } });
    useWebhookStore.getState().setAllDisabled(true);
    const runAction = jest.fn(async () => ({ ok: false, note: 'Job failed.' }));
    const stopped = await runWebhookEvent(event, { runAction });
    expect(stopped).toMatchObject({ duplicate: false, matched: 0, ran: [] });
    expect(stopped.blocked).toMatch(/All webhooks are off/);
    expect(runAction).not.toHaveBeenCalled();
    const dry = dryRunWebhookEvent(event);
    expect(dry.ok).toBe(false);
    expect(dry.reason).toMatch(/All webhooks are off/);
    expect(useWebhookStore.getState().seenIds['sched-1']).toBeUndefined();
    useWebhookStore.getState().setAllDisabled(false);
    const failed = await runWebhookEvent(event, { runAction });
    expect(failed.ran[0]).toMatchObject({ ruleId: rule.id, status: 'failed' });
    expect(useWebhookStore.getState().failed[0].event.id).toBe('sched-1');
    runAction.mockResolvedValueOnce({ ok: true, note: '' });
    const recovered = await recoverFailedWebhook('sched-1', { runAction, retryDelayMs: 0 });
    expect(recovered.ran[0]).toMatchObject({ status: 'passed', ruleId: rule.id });
  });

  it('inbound webhook signatures are verified before an event enters the catalog and refresh freshness', async () => {
    const body = JSON.stringify({ event: 'export.validated', format: 'pdf' });
    const now = 1_800_000_000_000;
    let accepted = 0;
    const handler = (signature: string, timestamp: string | number, verifyAt = now) => {
      const verification = verifyInboundWebhook({ body, signature, timestamp, secret: 'book-hook-secret', now: verifyAt });
      if (!verification.ok) return { ok: false, reason: verification.reason };
      accepted += 1;
      return { ok: true, event: JSON.parse(body) as { event: string; format: string } };
    };
    const signature = sha256.hmac('book-hook-secret', `${now}.${body}`);
    expect(handler(signature, now)).toMatchObject({ ok: true, event: { event: 'export.validated', format: 'pdf' } });
    expect(accepted).toBe(1);
    const later = now + 1000;
    expect(handler(`sha256=${sha256.hmac('book-hook-secret', `${later}.${body}`)}`, later, now + 2000).ok).toBe(true);
    expect(accepted).toBe(2);
    const old = now - 10 * 60 * 1000;
    expect(handler(sha256.hmac('book-hook-secret', `${old}.${body}`), old).ok).toBe(false);
    expect(handler('sha256=bad', now).ok).toBe(false);
    const future = now + 5 * 60 * 1000;
    expect(handler(sha256.hmac('book-hook-secret', `${future}.${body}`), future).ok).toBe(false);
    expect(accepted).toBe(2);
  });

  it('works with scheduled tasks, run events and book events in one catalog and redacts plan/action payloads', async () => {
    const rule = useWebhookStore.getState().addRule({ event: 'run.finished', conditions: [{ field: 'outcome', equals: 'ok' }], action: { kind: 'command', command: 'notify' } });
    const event = makeEvent({
      id: 'run-1', name: 'run.finished', runId: 'run-1', projectId: 'proj-1', origin: 'agent',
      payload: { outcome: 'ok', tool: 'export_book', plan: 'internal reasoning text', apiKey: 'k' },
    });
    const runAction = jest.fn(async () => ({ ok: true }));
    const result = await runWebhookEvent(event, { runAction });
    expect(result.ran[0]).toMatchObject({ ruleId: rule.id, status: 'passed' });
    expect(JSON.stringify(useWebhookStore.getState().history)).not.toContain('internal reasoning text');
    expect(dryRunWebhookEvent(event).preview?.payload).toEqual({ outcome: 'ok', tool: 'export_book', plan: '[removed private text]', apiKey: '[removed secret]' });
    // The event catalog refuses unknown names and wrong versions.
    expect(await runWebhookEvent({ ...event, name: 'nope' as never }, { runAction })).toMatchObject({ matched: 0 });
    expect(await runWebhookEvent({ ...event, version: 9 }, { runAction })).toMatchObject({ matched: 0 });
    expect(useWebhookStore.getState().rules).toHaveLength(1);
    const scheduled = makeEvent({ id: 'run-2', name: 'run.finished', runId: 'run-2', origin: 'schedule', payload: { outcome: 'ok' } });
    expect((await runWebhookEvent(scheduled, { runAction })).ran[0].status).toBe('passed');
  });
});

describe('Phase 2.0 Connections manager and API connectors with real catalog', () => {
  it('search returns only matching actions across data, agents and project scope and keeps default catalog statuses honest', () => {
    const shown = (m: ReturnType<typeof buildConnectionsManager>) => [...m.sections.installed, ...m.sections.available, ...m.sections['needs-setup']];
    const windows = buildConnectionsManager({ platform: 'windows' });
    expect(shown(windows).length).toBeGreaterThan(10);
    expect(shown(windows).find((i) => i.id === 'local-api')?.status).not.toBe('installed');
    // A version lists only what it can run: the Windows-only local API is left out on a phone.
    const manager = buildConnectionsManager({ platform: 'android' });
    expect(shown(manager).find((i) => i.id === 'local-api')).toBeUndefined();
    expect(shown(manager).length).toBeLessThan(shown(windows).length);
    expect(manager.actions.some((a) => a.source === 'template' && a.dataLeavesDevice)).toBe(true);
    expect(manager.actions.some((a) => a.source === 'catalog' && a.dataLeavesDevice === false)).toBe(true);
    const matches = searchConnectionActions(manager, 'github issues');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every((a) => /github/i.test(`${a.label} ${a.description} ${a.ownerTitle}`))).toBe(true);
    expect(matches.every((a) => a.definition)).toBe(true);
    expect(matches.length).toBeLessThan(manager.actions.length);
    expect(searchConnectionActions(manager, 'open-meteo').every((a) => a.dataLeavesDevice)).toBe(true);
    expect(searchConnectionActions(manager, 'no such action xyz')).toEqual([]);
  });

  it('previews an imported OpenAPI action and a provider template without leaking a secret value', () => {
    const imported = importOpenApi(JSON.stringify({
      openapi: '3.0.0', info: { title: 'Invoices', version: '1' }, servers: [{ url: 'https://invoices.example' }],
      paths: { '/invoices/{id}': { get: { summary: 'Read invoice', parameters: [{ name: 'id', in: 'path' }], responses: { '200': { description: 'ok' } } } } },
    }));
    expect(imported.actions[0].enabled).toBe(false);
    const connector = { ...connectorFromTemplate('github-repo-read', { projectId: 'p1' }), id: 'invoices', kind: 'rest' as const, baseUrl: 'https://invoices.example', actions: imported.actions, auth: 'bearer' as const, secretRef: { ref: 'invoices-token', location: 'header' as const, name: 'Authorization' } };
    const preview = previewApiAction(connector, imported.actions[0].id, { id: 'INV-42' });
    expect(preview.destination).toBe('https://invoices.example/invoices/INV-42');
    expect(preview.headers.authorization).toBe('Bearer [secure secret]');
    expect(preview.warnings).toContain('This action is off until you enable it.');
    expect(JSON.stringify(preview)).not.toContain('invoices-token');
    expect(localApiAllowed({ platform: 'windows', optIn: true })).toBe(true);
    expect(localApiAllowed({ platform: 'android', optIn: true })).toBe(false);
  });
});
