import { sha256 } from 'js-sha256';
import {
  EVENT_CATALOG, makeEvent, validateEvent, redactEventPayload, eventSummary, eventDefinition, isEventName,
} from '../../../src/extensions/eventCatalog';
import {
  useWebhookStore, normalizeWebhookRule,
} from '../../../src/extensions/webhookStore';
import {
  runWebhookEvent, recoverFailedWebhook, dryRunWebhookEvent, verifyInboundWebhook, conditionsMatch, ruleMatches,
} from '../../../src/extensions/webhookRunner';

function resetWebhooks(): void {
  useWebhookStore.setState({ rules: [], history: [], failed: [], seenIds: {}, disabledAll: false });
}

beforeEach(resetWebhooks);

describe('typed event catalog', () => {
  it('lists the shared events with versions, areas and preflight flags', () => {
    expect(EVENT_CATALOG.length).toBeGreaterThanOrEqual(35);
    for (const name of ['draft.saved', 'prompt.rewriteRequested', 'message.beforeSend', 'message.sent', 'tool.beforeCall', 'tool.completed', 'approval.requested', 'run.paused', 'run.resumed', 'file.imported', 'export.validated', 'model.loaded', 'critique.completed', 'revision.ready', 'pdf.validated', 'schedule.triggered', 'connection.expired', 'webhook.received']) {
      expect(isEventName(name)).toBe(true);
    }
    expect(eventDefinition('prompt.rewriteRequested')).toMatchObject({ preflight: true, version: 1 });
    expect(eventDefinition('message.sent')).toMatchObject({ preflight: false });
    expect(new Set(EVENT_CATALOG.map((e) => e.name)).size).toBe(EVENT_CATALOG.length);
    expect(isEventName('made.up')).toBe(false);
  });

  it('validates envelopes: unknown names, missing ids, wrong versions, bad payload and private content', () => {
    const event = makeEvent({ id: 'e1', name: 'message.sent', runId: 'r1', projectId: 'p1', origin: 'composer', payload: { chars: 12 } });
    expect(event).toMatchObject({ version: 1, preflight: false, projectId: 'p1' });
    expect(validateEvent(event)).toBeNull();
    expect(validateEvent({ ...event, name: 'nope' as never })).toMatch(/not in the catalog/);
    expect(validateEvent({ ...event, id: '' })).toMatch(/needs an id/);
    expect(validateEvent({ ...event, runId: '' })).toMatch(/needs a run id/);
    expect(validateEvent({ ...event, version: 2 })).toMatch(/expects .* version 1/);
    expect(validateEvent({ ...event, payload: [] as never })).toMatch(/payload must be an object/);
    expect(validateEvent({ ...event, payload: { private: true } })).toMatch(/Private content/);
    expect(validateEvent({ ...event, private: true })).toMatch(/Private content/);
    expect(() => makeEvent({ id: 'e1', name: 'bad' as never, runId: 'r1', origin: 'composer' })).toThrow();
    expect(() => makeEvent({ id: 'e1', name: 'message.sent', runId: 'r1', origin: 'composer', private: true })).toThrow(/Private/);
  });

  it('redacts secrets and private text for logs and keeps summaries to identity and outcome', () => {
    const payload = {
      tool: 'web_search', token: 'abc123', nested: { apiKey: 'xyz', content: 'private draft text', ok: true },
      prompt: 'do not log', list: [{ password: 'p' }],
    };
    const redacted = redactEventPayload(payload);
    expect(JSON.stringify(redacted)).not.toContain('abc123');
    expect(JSON.stringify(redacted)).not.toContain('xyz');
    expect(JSON.stringify(redacted)).not.toContain('private draft text');
    expect(JSON.stringify(redacted)).not.toContain('do not log');
    expect(redacted).toMatchObject({ tool: 'web_search', token: '[removed secret]', nested: { apiKey: '[removed secret]', content: '[removed private text]', ok: true } });
    expect(JSON.stringify(redactEventPayload(payload).nested)).not.toContain('private draft');
    const event = makeEvent({ id: 'e2', name: 'message.sent', runId: 'r1', origin: 'composer', payload: { text: 'secret chat text', token: 't' } });
    expect(eventSummary(event)).toEqual({ id: 'e2', name: 'message.sent', version: 1, runId: 'r1', projectId: null, origin: 'composer', at: event.at, preflight: false });
    expect(JSON.stringify(eventSummary(event))).not.toContain('secret chat text');
  });
});

describe('webhook rules and execution', () => {
  it('normalizes rules with conditions, project scope, static targets and bounded limits', () => {
    const rule = normalizeWebhookRule({
      name: '  Log terminal run  ', event: 'tool.completed',
      conditions: [{ field: 'tool', equals: 'run_terminal' }, { field: 'error', exists: false }, { field: 'bad' }, { field: '' }],
      scope: { projectId: 'p1' }, action: { kind: 'command', command: '  echo done  ' }, retryLimit: 99, cooldownMs: 99999999999,
    });
    expect(rule).toMatchObject({ name: 'Log terminal run', event: 'tool.completed', scope: { projectId: 'p1' }, action: { kind: 'command', command: 'echo done' }, retryLimit: 5, enabled: true, outboundOptIn: false });
    expect(rule.conditions).toEqual([{ field: 'tool', equals: 'run_terminal' }, { field: 'error', exists: false }, { field: 'bad', exists: true }]);
    expect(() => normalizeWebhookRule({ event: 'tool.completed', action: { kind: 'command', command: '  ' } })).toThrow(/command/);
    expect(() => normalizeWebhookRule({ event: 'tool.completed', action: { kind: 'http', url: 'ftp://bad' } })).toThrow(/http/);
    expect(() => normalizeWebhookRule({ event: 'not.an.event' as never, action: { kind: 'http', url: 'https://x.test' } })).toThrow(/catalog/);
    const http = normalizeWebhookRule({ event: 'message.sent', action: { kind: 'http', url: 'https://hooks.example/run' } });
    expect(http.outboundOptIn).toBe(false);
    expect(http.retryLimit).toBe(0);
    expect(normalizeWebhookRule({ event: 'message.sent', action: { kind: 'http', url: 'https://x.test' }, outboundOptIn: true }).outboundOptIn).toBe(true);
  });

  it('matches conditions, project scope, cooldown and run rules once per event with bounded retries', async () => {
    const rule = useWebhookStore.getState().addRule({
      event: 'tool.completed', conditions: [{ field: 'tool', equals: 'write_file' }],
      scope: { projectId: 'p1' }, action: { kind: 'command', command: 'echo ok' }, retryLimit: 2, cooldownMs: 1000,
    });
    const otherProject = makeEvent({ id: 'e-other', name: 'tool.completed', runId: 'r1', projectId: 'p2', origin: 'tool', payload: { tool: 'write_file' } });
    expect(ruleMatches(rule, otherProject)).toBe(false);
    const event = makeEvent({ id: 'e1', name: 'tool.completed', runId: 'r1', projectId: 'p1', origin: 'tool', payload: { tool: 'write_file', chars: 3 } });
    expect(ruleMatches(rule, event)).toBe(true);
    expect(conditionsMatch([{ field: 'tool', equals: 'write_file' }, { field: 'missing', exists: false }], event.payload)).toBe(true);
    let writes = 0;
    const runner = jest.fn(async () => {
      writes += 1;
      return writes < 3 ? { ok: false, note: 'temporary failure' } : { ok: true };
    });
    const result = await runWebhookEvent(event, { runAction: runner, retryDelayMs: 0, now: 1000 });
    expect(result.duplicate).toBe(false);
    expect(result.matched).toBe(1);
    expect(result.ran[0]).toMatchObject({ ruleId: rule.id, eventId: 'e1', status: 'passed', attempts: 3 });
    expect(runner).toHaveBeenCalledTimes(3);
    expect(writes).toBe(3);
    const again = await runWebhookEvent(event, { runAction: runner, retryDelayMs: 0, now: 1001 });
    expect(again.duplicate).toBe(true);
    expect(runner).toHaveBeenCalledTimes(3);
    expect(useWebhookStore.getState().history.filter((h) => h.eventId === 'e1').length).toBe(1);
    const next = makeEvent({ id: 'e2', name: 'tool.completed', runId: 'r1', projectId: 'p1', origin: 'tool', payload: { tool: 'write_file' } });
    const cool = await runWebhookEvent(next, { runAction: runner, now: 1500 });
    expect(cool.ran[0]).toMatchObject({ status: 'skipped', eventId: 'e2' });
    const later = makeEvent({ id: 'e3', name: 'tool.completed', runId: 'r1', projectId: 'p1', origin: 'tool', payload: { tool: 'write_file' } });
    runner.mockResolvedValueOnce({ ok: true });
    const ranLater = await runWebhookEvent(later, { runAction: runner, now: 3000 });
    expect(ranLater.ran[0].status).toBe('passed');
  });

  it('records a failed webhook once, recovers only the failed rules, and never repeats a completed rule', async () => {
    const good = useWebhookStore.getState().addRule({ event: 'message.sent', action: { kind: 'command', command: 'echo good' }, retryLimit: 0 });
    const bad = useWebhookStore.getState().addRule({ event: 'message.sent', action: { kind: 'command', command: 'echo bad' }, retryLimit: 1 });
    const event = makeEvent({ id: 'e-fail', name: 'message.sent', runId: 'r2', origin: 'composer', payload: { chars: 4 } });
    const runAction = jest.fn(async (rule: typeof good) => rule.id === bad.id ? { ok: false, note: 'Command failed.' } : { ok: true });
    const result = await runWebhookEvent(event, { runAction, retryDelayMs: 0 });
    expect(result.ran.find((h) => h.ruleId === good.id)?.status).toBe('passed');
    expect(result.ran.find((h) => h.ruleId === bad.id)).toMatchObject({ status: 'failed', attempts: 2 });
    expect(runAction).toHaveBeenCalledTimes(3);
    expect(useWebhookStore.getState().failed).toHaveLength(1);
    expect(useWebhookStore.getState().failed[0].event.payload).toEqual({ chars: 4 });
    runAction.mockClear();
    runAction.mockResolvedValue({ ok: true });
    const recovered = await recoverFailedWebhook('e-fail', { runAction, retryDelayMs: 0 });
    expect(recovered.matched).toBe(1);
    expect(recovered.ran.map((h) => h.ruleId)).toEqual([bad.id]);
    expect(runAction).toHaveBeenCalledTimes(1);
    expect(useWebhookStore.getState().failed).toHaveLength(0);
    expect(useWebhookStore.getState().history.some((h) => h.eventId === 'e-fail' && h.ruleId === bad.id && h.status === 'passed')).toBe(true);
    expect(await recoverFailedWebhook('e-fail')).toMatchObject({ matched: 0 });
  });

  it('refuses private events, disabled-all and deep chains, and requires outbound opt-in for HTTP', async () => {
    const httpRule = useWebhookStore.getState().addRule({ event: 'message.sent', action: { kind: 'http', url: 'https://hooks.example/x' } });
    const event = makeEvent({ id: 'e-http', name: 'message.sent', runId: 'r1', origin: 'composer', payload: { chars: 2 } });
    const result = await runWebhookEvent(event, { runAction: async () => ({ ok: true }) });
    expect(result.ran[0]).toMatchObject({ status: 'failed', attempts: 1 });
    expect(result.ran[0].note).toMatch(/outbound permission/);
    expect(httpRule.outboundOptIn).toBe(false);
    useWebhookStore.getState().setAllDisabled(true);
    const disabled = await runWebhookEvent(makeEvent({ id: 'e-off', name: 'message.sent', runId: 'r1', origin: 'composer' }), { runAction: async () => ({ ok: true }) });
    expect(disabled.blocked).toMatch(/All webhooks are off/);
    expect(disabled.ran).toEqual([]);
    useWebhookStore.getState().setAllDisabled(false);
    const deep = await runWebhookEvent(makeEvent({ id: 'e-deep', name: 'message.sent', runId: 'r1', origin: 'composer', payload: { depth: 3 } }), { runAction: async () => ({ ok: true }) });
    expect(deep.blocked).toMatch(/too deep/);
    const privateEvent = makeEvent({ id: 'e1', name: 'message.sent', runId: 'r1', origin: 'composer', payload: { token: 'secret-token', text: 'private words' } });
    const dry = dryRunWebhookEvent(privateEvent);
    expect(dry.ok).toBe(true);
    expect(JSON.stringify(dry)).not.toContain('secret-token');
    expect(JSON.stringify(dry)).not.toContain('private words');
    expect(dry.matchedRules.length).toBe(1);
    expect(useWebhookStore.getState().history.some((h) => h.eventId === 'e1')).toBe(false);
    const before = useWebhookStore.getState().history.length;
    expect(dryRunWebhookEvent(privateEvent).preview?.payload).toEqual({ token: '[removed secret]', text: '[removed private text]' });
    expect(useWebhookStore.getState().history.length).toBe(before);
  });

  it('verifies inbound webhook signatures and timestamp freshness before accepting an event', () => {
    const body = JSON.stringify({ event: 'tool.completed' });
    const timestamp = 1_800_000_000_000;
    const secret = 'inbound-secret';
    const signature = `sha256=${sha256.hmac(secret, `${timestamp}.${body}`)}`;
    expect(verifyInboundWebhook({ body, signature, timestamp, secret, now: timestamp + 1000 })).toMatchObject({ ok: true, ageMs: 1000 });
    expect(verifyInboundWebhook({ body, signature: signature.replace(/^sha256=/, ''), timestamp: String(timestamp), secret, now: timestamp + 1000 }).ok).toBe(true);
    expect(verifyInboundWebhook({ body, signature, timestamp, secret, now: timestamp + 10 * 60 * 1000 }).reason).toMatch(/too old/);
    expect(verifyInboundWebhook({ body, signature, timestamp: timestamp + 5 * 60 * 1000, secret, now: timestamp }).reason).toMatch(/future/);
    expect(verifyInboundWebhook({ body, signature: 'sha256=deadbeef', timestamp, secret, now: timestamp + 1000 }).reason).toMatch(/signature does not match/);
    expect(verifyInboundWebhook({ body, signature, timestamp: '', secret, now: timestamp + 1000 }).ok).toBe(false);
    expect(verifyInboundWebhook({ body, signature, timestamp, secret: '', now: timestamp + 1000 }).reason).toMatch(/No webhook secret/);
    expect(verifyInboundWebhook({ body: `${body} `, signature, timestamp, secret, now: timestamp + 1000 }).ok).toBe(false);
  });
});
