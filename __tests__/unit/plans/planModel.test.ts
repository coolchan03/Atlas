import { dueStep, checkPhoneAction, checkStep, type Plan, type PlanStep, type PhoneState } from '../../../src/plans/planModel';

const at = (hour: number, minute = 0) => { const d = new Date(2026, 11, 6, hour, minute, 0, 0); return d.getTime(); };
const phone = (hour: number, extra: Partial<PhoneState> = {}): PhoneState => ({ now: at(hour), batteryPercent: 80, events: new Set(), ...extra });

const news: PlanStep = { id: 'news', title: 'News briefing', action: { kind: 'prompt', prompt: 'Brief me on the news' }, start: { kind: 'time', hour: 5, minute: 0 } };
const docs: PlanStep = { id: 'docs', title: 'Summarise 5 documents', action: { kind: 'prompt', prompt: 'Summarise 5 documents' }, start: { kind: 'after_previous' } };
const plan = (steps: PlanStep[], stop: Plan['stop'] = []): Plan => ({ id: 'p', name: 'Morning', steps, stop, enabled: true });

describe('a plan runs its steps in order, each with its own start rule', () => {
  it('waits for the time, then runs the first step, then the one below it when the first is done', () => {
    const p = plan([news, docs]);
    expect(dueStep(p, { done: [] }, phone(4, { now: at(4, 59) }))).toBeNull();
    expect(dueStep(p, { done: [] }, phone(5, { now: at(5, 0) }))?.id).toBe('news');
    expect(dueStep(p, { done: ['news'] }, phone(5, { now: at(5, 1) }))?.id).toBe('docs');
    expect(dueStep(p, { done: ['news', 'docs'] }, phone(5, { now: at(5, 2) }))).toBeNull();
  });

  it('starts a step on an activity event, such as charging, once the step above is done', () => {
    const charging: PlanStep = { ...docs, id: 'charge', start: { kind: 'event', event: 'charging' } };
    const p = plan([news, charging]);
    expect(dueStep(p, { done: ['news'] }, phone(9))).toBeNull();
    expect(dueStep(p, { done: ['news'] }, phone(9, { events: new Set(['charging']) }))?.id).toBe('charge');
  });

  it('stops after the number of steps, or past the end time, or below the battery level', () => {
    const p = plan([news, docs], [{ kind: 'after_steps', count: 1 }]);
    expect(dueStep(p, { done: ['news'] }, phone(6))).toBeNull();
    expect(dueStep(plan([news, docs], [{ kind: 'until', hour: 6, minute: 0 }]), { done: [] }, phone(6, { now: at(6, 30) }))).toBeNull();
    expect(dueStep(plan([news], [{ kind: 'battery_below', percent: 20 }]), { done: [] }, phone(5, { now: at(5, 1), batteryPercent: 15 }))).toBeNull();
  });
});

describe('the phone-action gate lets a plan open links and apps but never change system settings', () => {
  it('allows web links, calls, mail, maps and ordinary apps', () => {
    expect(checkPhoneAction({ kind: 'open_url', url: 'https://www.bbc.co.uk/news' }).ok).toBe(true);
    expect(checkPhoneAction({ kind: 'call', number: '+44 20 7946 0000' }).ok).toBe(true);
    expect(checkPhoneAction({ kind: 'email', to: 'me@example.com' }).ok).toBe(true);
    expect(checkPhoneAction({ kind: 'map', query: 'Hyde Park' }).ok).toBe(true);
    expect(checkPhoneAction({ kind: 'open_app', packageName: 'com.spotify.music' }).ok).toBe(true);
  });

  it('refuses settings, device admin, package installers, and non-web links', () => {
    expect(checkPhoneAction({ kind: 'open_app', packageName: 'com.android.settings' }).ok).toBe(false);
    expect(checkPhoneAction({ kind: 'open_app', packageName: 'com.android.settings.wifi' }).ok).toBe(false);
    expect(checkPhoneAction({ kind: 'open_app', packageName: 'com.android.packageinstaller' }).ok).toBe(false);
    expect(checkPhoneAction({ kind: 'open_url', url: 'intent://android.settings.WIFI_SETTINGS' }).ok).toBe(false);
    expect(checkPhoneAction({ kind: 'open_url', url: 'file:///data/data/x' }).ok).toBe(false);
  });

  it('a refused step stops the plan rather than skipping to the next step', () => {
    const bad: PlanStep = { id: 'bad', title: 'Wi-Fi', action: { kind: 'phone', action: { kind: 'open_app', packageName: 'com.android.settings' } }, start: { kind: 'time', hour: 5, minute: 0 } };
    expect(checkStep(bad).ok).toBe(false);
    expect(dueStep(plan([bad, news]), { done: [] }, phone(6))).toBeNull();
  });
});
