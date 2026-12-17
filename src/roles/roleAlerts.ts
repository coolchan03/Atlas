/**
 * Hand-off notices for the role runner: when a role needs the person's answer, stops for good on a task, or finishes its list,
 * the phone says so in a plain line, once. Same switch and quiet hours as the other task notices (Scheduled tasks).
 */
import type { RoleRunState } from './roleRunner';
import { roleNotices } from '../tasks/roleNotices';

export interface RoleAlert { key: string; title: string; body: string }

/** The notices this state calls for that were not sent yet. Pure: `sent` holds the keys already sent. */
export function pendingRoleAlerts(state: RoleRunState, wasRunning: boolean, sent: ReadonlySet<string>): RoleAlert[] {
  const title = `Atlantis: ${state.profile.name}`.slice(0, 80);
  const out: RoleAlert[] = roleNotices(state.queue).map((n) => ({ key: `${n.kind}:${n.id}:${n.text}`, title, body: n.text.slice(0, 180) }));
  const done = state.queue.tasks.filter((t) => t.status === 'done').length;
  if (wasRunning && !state.running) {
    const why = state.stopReason ?? (state.queue.tasks.every((t) => t.status === 'done') ? `Finished all ${done} tasks.` : `Paused with ${done} of ${state.queue.tasks.length} tasks done.`);
    out.push({ key: `end:${state.queue.tasks.length}:${done}:${why}`, title, body: why });
  }
  return out.filter((a) => !sent.has(a.key));
}

const sent = new Set<string>();
let wasRunning = false;

/** Called on every runner change: posts the new notices. Never throws. */
export function alertRoleChange(state: RoleRunState | null): void {
  if (!state) { wasRunning = false; return; }
  const alerts = pendingRoleAlerts(state, wasRunning, sent);
  wasRunning = state.running;
  if (!alerts.length) return;
  const { postNotice } = require('../schedule/resultAlerts') as typeof import('../schedule/resultAlerts');
  for (const a of alerts) {
    sent.add(a.key);
    postNotice({ id: `role-${a.key}`.slice(0, 120), title: a.title, body: a.body }).catch(() => undefined);
  }
}
