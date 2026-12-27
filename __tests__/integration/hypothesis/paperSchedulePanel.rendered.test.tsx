/**
 * Audit A06 rendered flow: Windows host paper-test panel, config save, schedule modes, Task Scheduler register/unregister,
 * run now, errors, unsupported host, off-Windows notice and Paper tab wiring.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const frozenExperiment = {
  id: 'exp-1', protocolId: 'proto-1', features: ['x'], target: 'y', naiveBaseline: 1,
  frozen: { kind: 'linear', means: [0], stds: [1], coefficients: [2], intercept: 1, residualQuantile: 0.2 },
};

interface HostOptions {
  configured?: boolean;
  unsupported?: boolean;
  nodeAvailable?: boolean;
  failOn?: string;
  failMessage?: string;
}

function makeHost(options: HostOptions = {}) {
  const configured = options.configured !== false;
  const supported = options.unsupported !== true;
  const nodeAvailable = options.nodeAvailable !== false;
  let schedule: Record<string, any> = { enabled: false, paused: false, timezone: 'UTC', runAtLocal: '09:00', failures: 0 };
  let status: Record<string, any> = {
    available: supported, configured, experimentId: configured ? 'exp-1' : null, taskName: 'Atlantis Paper Test',
    schedule,
    task: { supported, registered: false, taskName: null, runAt: null, timezone: null, inSync: false, lastRegisteredAt: null, lastError: null },
    lastRun: { dateKey: '2026-12-25', addedPredictions: 1, addedScores: 1 },
    totals: { predictions: 2, scores: 1, open: 1, runs: 1 }, observations: 3, truths: 2,
    runtime: { nodePath: "/fake/node.exe", nodeAvailable, reason: nodeAvailable ? '' : 'Node.js was not found at /fake/node.exe.' },
    warnings: ['Small sample.'],
  };
  let config: Record<string, any> = {
    configured, experiment: configured ? { ...frozenExperiment } : null, taskName: 'Atlantis Paper Test', schedule,
    observationCount: 3, truthCount: 2,
  };
  const calls: Array<{ name: string; req: Record<string, any> }> = [];
  const syncSchedule = (next: Record<string, any>) => {
    schedule = next;
    config = { ...config, schedule };
    status = { ...status, schedule };
  };
  const ext = jest.fn(async (name: string, req: Record<string, any> = {}) => {
    calls.push({ name, req });
    if (options.failOn === name) throw new Error(options.failMessage || 'Host refused the change.');
    switch (name) {
      case 'paper:status': return status;
      case 'screen:control:status': return { enabled: false };
      case 'paper:config:get': return config;
      case 'paper:config:save':
        config = {
          ...config, configured: true, experiment: req.experiment, taskName: req.taskName ?? config.taskName,
          schedule: { ...schedule, ...(req.schedule || {}) },
        };
        schedule = config.schedule;
        status = { ...status, configured: true, experimentId: req.experiment?.id ?? status.experimentId, taskName: config.taskName, schedule };
        return config;
      case 'paper:schedule:set': {
        let next = { ...schedule };
        if (req.mode === 'on') next = { ...next, enabled: true, paused: false };
        else if (req.mode === 'paused') next = { ...next, enabled: true, paused: true };
        else next = { ...next, enabled: false, paused: false };
        syncSchedule(next);
        return { schedule, status };
      }
      case 'paper:task:register':
        status = {
          ...status,
          task: { ...status.task, registered: true, taskName: config.taskName, runAt: schedule.runAtLocal, timezone: schedule.timezone, inSync: true, lastRegisteredAt: '2026-12-26T10:00:00.000Z', lastError: null },
        };
        return { registered: true, taskName: config.taskName };
      case 'paper:task:unregister':
        status = { ...status, task: { ...status.task, registered: false, inSync: false } };
        return { registered: false };
      case 'paper:run:now':
        return {
          result: { ran: true, plan: { action: 'run', reason: 'forced run', runDateKey: '2026-12-26' }, addedPredictions: 2, addedScores: 1, reasons: ['Two new rows.'] },
          status,
        };
      default: throw new Error(`Unexpected host call: ${name}`);
    }
  });
  (globalThis as { atlasHost?: unknown }).atlasHost = { ext };
  const setNodeAvailable = (available: boolean) => {
    status = {
      ...status,
      runtime: { nodePath: '/fake/node.exe', nodeAvailable: available, reason: available ? '' : 'Node.js was not found at /fake/node.exe.' },
      warnings: available ? ['Small sample.'] : ['Small sample.', 'Node.js was not found at /fake/node.exe.'],
    };
  };
  return { ext, calls, setNodeAvailable };
}

beforeEach(() => {
  installNativeBoundary({ fs: true });
  delete (globalThis as { atlasHost?: unknown }).atlasHost;
});
afterEach(() => { delete (globalThis as { atlasHost?: unknown }).atlasHost; });

it('explains the Windows-only limit off Windows and when the desktop bridge is missing on Windows', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { PaperTestPanel } = require('../../../src/windowsHost/PaperTestPanel');
  const view = rtl.render(React.createElement(PaperTestPanel));
  expect(String(view.getByTestId('paper-host-unavailable').props.children)).toMatch(/only in the Windows app/i);
  expect(view.queryByTestId('paper-host-config-form')).toBeNull();
  view.unmount();

  (globalThis as { atlasHost?: unknown }).atlasHost = {};
  const second = rtl.render(React.createElement(PaperTestPanel));
  expect(String(second.getByTestId('paper-host-unavailable').props.children)).toMatch(/desktop bridge is not connected/i);
  expect(second.queryByTestId('paper-host-save')).toBeNull();
  second.unmount();
});

it('loads status, saves config, enables, registers, runs now, pauses, resumes and unregisters', async () => {
  const host = makeHost({ configured: false });
  const rtl = requireRTL();
  const React = require('react');
  const { PaperTestPanel } = require('../../../src/windowsHost/PaperTestPanel');
  const view = rtl.render(React.createElement(PaperTestPanel, { frozenExperiment }));

  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-config-state').props.children)).toMatch(/No config is saved/));
  expect(String(view.getByTestId('paper-host-task-status').props.children)).toMatch(/No Windows task is registered yet/);
  expect(String(view.getByTestId('paper-host-totals').props.children)).toMatch(/2 predictions, 1 scored, 1 open, 1 runs/);
  expect(String(view.getByTestId('paper-host-last-run').props.children)).toMatch(/dateKey: 2026-12-25/);
  expect(String(view.getByTestId('paper-host-warning-0').props.children)).toMatch(/Small sample/);
  expect(view.getByTestId('paper-host-experiment').props.value).toContain('"id": "exp-1"');
  expect(view.getByTestId('paper-host-save-first')).toBeTruthy();

  rtl.fireEvent.changeText(view.getByTestId('paper-host-task-name'), 'Atlas Paper');
  rtl.fireEvent.changeText(view.getByTestId('paper-host-timezone'), 'America/New_York');
  rtl.fireEvent.changeText(view.getByTestId('paper-host-run-at'), '07:30');
  rtl.fireEvent(view.getByTestId('paper-host-enabled'), 'valueChange', true);
  rtl.fireEvent.press(view.getByTestId('paper-host-save'));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-notice').props.children)).toMatch(/Config saved/));
  const saveCall = host.calls.find((call) => call.name === 'paper:config:save');
  expect(saveCall?.req).toMatchObject({
    experiment: { id: 'exp-1' }, taskName: 'Atlas Paper',
    schedule: { enabled: true, paused: false, timezone: 'America/New_York', runAtLocal: '07:30' },
  });
  expect(saveCall?.req).not.toHaveProperty('approved');
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-config-state').props.children)).toMatch(/Config is saved on this PC for experiment exp-1/));

  rtl.fireEvent.press(view.getByTestId('paper-host-register'));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-task-status').props.children)).toMatch(/Task "Atlas Paper" is registered for 07:30 \(America\/New_York\)/));
  expect(host.calls.some((call) => call.name === 'paper:task:register')).toBe(true);
  expect(String(view.getByTestId('paper-host-notice').props.children)).toMatch(/Windows task registered/);

  rtl.fireEvent.press(view.getByTestId('paper-host-run-now'));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-run-result').props.children)).toMatch(/2 predictions and 1 score added/));
  expect(host.calls.some((call) => call.name === 'paper:run:now')).toBe(true);

  rtl.fireEvent.press(view.getByTestId('paper-host-pause'));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-schedule-state').props.children)).toMatch(/on but paused/));
  expect(host.calls.filter((call) => call.name === 'paper:schedule:set').pop()?.req).toEqual({ mode: 'paused' });

  rtl.fireEvent.press(view.getByTestId('paper-host-resume'));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-schedule-state').props.children)).toMatch(/Daily schedule is on at 07:30/));
  expect(host.calls.filter((call) => call.name === 'paper:schedule:set').pop()?.req).toEqual({ mode: 'on' });

  rtl.fireEvent.press(view.getByTestId('paper-host-unregister'));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-task-status').props.children)).toMatch(/No Windows task is registered yet/));
  expect(host.calls.some((call) => call.name === 'paper:task:unregister')).toBe(true);
  view.unmount();
});

it('blocks Task Scheduler registration through the action gate when the host reports a missing Node runtime', async () => {
  const host = makeHost({ configured: true, nodeAvailable: false });
  const rtl = requireRTL();
  const React = require('react');
  const { PaperTestPanel } = require('../../../src/windowsHost/PaperTestPanel');
  const view = rtl.render(React.createElement(PaperTestPanel, { frozenExperiment }));
  await rtl.waitFor(() => expect(view.getByTestId('paper-host-register-gate')).toBeTruthy());
  await rtl.waitFor(() => expect(view.getByText(/Node\.js was not found/)).toBeTruthy());
  expect(view.getByTestId('paper-host-register').props.accessibilityState.disabled).toBe(true);
  rtl.fireEvent.press(view.getByTestId('paper-host-register'));
  expect(host.calls.some((call) => call.name === 'paper:task:register')).toBe(false);
  // After Node is installed, Refresh re-probes the gate and enables registration without a remount.
  rtl.fireEvent.press(view.getByTestId('paper-host-enable'));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-notice').props.children)).toMatch(/schedule enabled/));
  await rtl.waitFor(() => expect(view.getByTestId('paper-host-refresh').props.accessibilityState.disabled).not.toBe(true));
  host.setNodeAvailable(true);
  rtl.fireEvent.press(view.getByTestId('paper-host-refresh'));
  for (let i = 0; i < 60 && view.queryByTestId('paper-host-register-gate'); i += 1) {
    await rtl.act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  }
  expect(view.queryByTestId('paper-host-register-gate')).toBeNull();
  expect(view.getByTestId('paper-host-register').props.accessibilityState.disabled).not.toBe(true);
  view.unmount();
});

it('requires one config save before enabling and rejects invalid JSON locally', async () => {
  const host = makeHost({ configured: false });
  const rtl = requireRTL();
  const React = require('react');
  const { PaperTestPanel } = require('../../../src/windowsHost/PaperTestPanel');
  const view = rtl.render(React.createElement(PaperTestPanel));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-config-state').props.children)).toMatch(/No config is saved/));
  rtl.fireEvent.press(view.getByTestId('paper-host-save'));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-error').props.children)).toMatch(/must be valid JSON/));
  expect(host.calls.some((call) => call.name === 'paper:config:save')).toBe(false);
  expect(view.getByTestId('paper-host-enable').props.accessibilityState.disabled).toBe(true);
  view.unmount();
});

it('shows a host refusal and an unsupported Task Scheduler state without claiming success', async () => {
  makeHost({ failOn: 'paper:config:save', failMessage: 'Host disk is read-only.' });
  const rtl = requireRTL();
  const React = require('react');
  const { PaperTestPanel } = require('../../../src/windowsHost/PaperTestPanel');
  const view = rtl.render(React.createElement(PaperTestPanel, { frozenExperiment }));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-config-state').props.children)).toMatch(/Config is saved/));
  rtl.fireEvent.press(view.getByTestId('paper-host-save'));
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-error').props.children)).toBe('Host disk is read-only.'));
  expect(view.queryByTestId('paper-host-notice')).toBeNull();
  view.unmount();

  const unsupported = makeHost({ unsupported: true });
  const second = rtl.render(React.createElement(PaperTestPanel, { frozenExperiment }));
  await rtl.waitFor(() => expect(second.getByTestId('paper-host-unsupported')).toBeTruthy());
  expect(String(second.getByTestId('paper-host-task-status').props.children)).toMatch(/not supported on this host/);
  expect(second.getByTestId('paper-host-register').props.accessibilityState.disabled).toBe(true);
  expect(second.getByTestId('paper-host-unregister').props.accessibilityState.disabled).toBe(true);
  expect(unsupported.calls.some((call) => call.name === 'paper:task:register')).toBe(false);
  second.unmount();
});

it('wires the panel into the existing Paper tab and prefills its frozen model', async () => {
  makeHost({ configured: false });
  const rtl = requireRTL();
  const React = require('react');
  const { PaperTab } = require('../../../src/hypothesis/ui/PaperTab');
  const { useHypothesisStore } = require('../../../src/hypothesis/store');
  useHypothesisStore.setState({
    paperExperiments: [{
      ...frozenExperiment, protocolVersion: 1, title: 'Frozen model', kind: 'trading',
      trainingMae: 0.1, trainingRmse: 0.2, frozenAt: '2026-01-01T00:00:00.000Z',
    }],
    ledger: [],
    schedule: { enabled: false, paused: false, timezone: 'UTC', runAtLocal: '09:00', failures: 0 },
  });
  const view = rtl.render(React.createElement(PaperTab));
  expect(view.getByTestId('hypothesis-paper-tab')).toBeTruthy();
  expect(view.getByTestId('paper-host-panel')).toBeTruthy();
  await rtl.waitFor(() => expect(String(view.getByTestId('paper-host-config-state').props.children)).toMatch(/No config is saved/));
  expect(view.getByTestId('paper-host-experiment').props.value).toContain('"id": "exp-1"');
  view.unmount();
});
