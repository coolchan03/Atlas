/**
 * The chat shows what Atlas is doing while it works: the step running now, each step that worked or did not (with why), a
 * note on partial progress and the checklist. When the run ends, a one-line summary stays and opens to the details.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

it('shows the live steps while a run goes on, then the summary once it ends', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const live = require('../../../src/services/progress/liveProgress');
  const { LiveProgressPanel, RunSummaryCard } = require('../../../src/components/LiveProgressPanel');

  live.beginRun('c1');
  const view = rtl.render(React.createElement(LiveProgressPanel, { runKey: 'c1' }));
  expect(view.getByText(/^Reading your message/)).toBeTruthy();

  rtl.act(() => {
    live.endStep('c1', live.startStep('c1', 'Searching the web for "x"'), { ok: true, text: 'Searched the web for "x": 6 results' });
    live.endStep('c1', live.startStep('c1', 'Running "npm test"'), { ok: false, why: 'cart total: expected 3 but got 2' });
    live.note('c1', '1 of 2 files done; now b.ts.');
    live.startStep('c1', 'Writing b.ts (2 of 2)');
    live.setChecklist('c1', 'This coding step', ['Write the change', 'Check the files']);
  });
  expect(view.getByText('Searched the web for "x": 6 results')).toBeTruthy();
  expect(view.getByText('cart total: expected 3 but got 2')).toBeTruthy();
  expect(view.getByText('1 of 2 files done; now b.ts.')).toBeTruthy();
  expect(view.getByText('Writing b.ts (2 of 2)')).toBeTruthy();
  expect(view.queryByText(/· \d+ s$/)).toBeNull();
  expect(view.getByTestId('live-progress-checklist')).toBeTruthy();

  const { useAppStore } = require('../../../src/stores/appStore');
  rtl.act(() => { useAppStore.getState().updateSettings({ showGenerationDetails: true }); });
  expect(view.getByText(/^Writing b\.ts \(2 of 2\) · \d+ s$/)).toBeTruthy();
  rtl.act(() => {
    useAppStore.getState().updateSettings({ showGenerationDetails: false });
    live.endRun('c1');
  });
  expect(view.queryByTestId('live-progress')).toBeNull();

  const summary = rtl.render(React.createElement(RunSummaryCard, { runKey: 'c1' }));
  expect(summary.getByText('3 steps: 1 worked, 2 did not, 2 things left.')).toBeTruthy();
  expect(summary.queryByTestId('run-summary-details')).toBeNull();
  rtl.fireEvent.press(summary.getByTestId('run-summary-toggle'));
  expect(summary.getByTestId('run-summary-details')).toBeTruthy();
  expect(summary.getByText(/Left to do: Write the change; Check the files/)).toBeTruthy();
  expect(summary.queryByTestId('shelly-celebrate-art')).toBeNull();
});

it('shows what the model is writing under a running step, and warns when it has gone quiet', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const live = require('../../../src/services/progress/liveProgress');
  const { LiveProgressPanel } = require('../../../src/components/LiveProgressPanel');

  live.beginRun('c-detail');
  const id = live.startStep('c-detail', 'Asking the model for the change');
  live.setStepDetail('c-detail', id, 'Writing src/app.ts · 120 characters · ...const x = 1');
  live.useLiveProgress.setState((s: any) => ({
    runs: { ...s.runs, 'c-detail': { ...s.runs['c-detail'], steps: s.runs['c-detail'].steps.map((step: any) => (step.id === id ? { ...step, lastActivityAt: Date.now() - 25_000 } : step)) } },
  }));
  const view = rtl.render(React.createElement(LiveProgressPanel, { runKey: 'c-detail' }));
  expect(view.getByTestId('live-step-detail').props.children).toContain('Writing src/app.ts');
  expect(view.getByTestId('live-step-stuck').props.children).toMatch(/No new output for \d+ s/);
  rtl.act(() => { live.endRun('c-detail'); });
});

it('shows live phase output and warns when the model stops sending new text', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const live = require('../../../src/services/progress/liveProgress');
  const { LiveProgressPanel } = require('../../../src/components/LiveProgressPanel');

  live.beginRun('c-phase');
  live.setPhase('c-phase', 'Writing');
  live.setPhaseDetail('c-phase', 'Writing · 1,240 characters');
  live.useLiveProgress.setState((s: any) => ({ runs: { ...s.runs, 'c-phase': { ...s.runs['c-phase'], lastActivityAt: Date.now() - 25_000 } } }));
  const view = rtl.render(React.createElement(LiveProgressPanel, { runKey: 'c-phase' }));
  expect(view.getByTestId('live-progress-phase-detail').props.children).toBe('Writing · 1,240 characters');
  expect(view.getByTestId('live-progress-phase-stuck').props.children).toMatch(/No new output for \d+ s/);
  rtl.act(() => { live.endRun('c-phase'); });
});

it('shows the celebrate Shelly when a run ends clean', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const live = require('../../../src/services/progress/liveProgress');
  const { RunSummaryCard } = require('../../../src/components/LiveProgressPanel');

  live.beginRun('c2');
  live.endStep('c2', live.startStep('c2', 'Writing src/hello.ts'), { ok: true });
  live.endRun('c2');

  const summary = rtl.render(React.createElement(RunSummaryCard, { runKey: 'c2' }));
  expect(summary.getByText('1 step, all worked.')).toBeTruthy();
  expect(summary.getByTestId('shelly-celebrate-art')).toBeTruthy();
});

it('offers Continue with the next step when a run stops with steps left, and hides it on a clean run', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const live = require('../../../src/services/progress/liveProgress');
  const { RunSummaryCard } = require('../../../src/components/LiveProgressPanel');

  live.beginRun('c3');
  live.setChecklist('c3', 'This coding step', ['Write the change', 'Check the files']);
  live.endStep('c3', live.startStep('c3', 'Writing the change'), { ok: false, why: 'file is locked' });
  live.endRun('c3');

  const onContinue = jest.fn();
  const summary = rtl.render(React.createElement(RunSummaryCard, { runKey: 'c3', onContinue }));
  rtl.fireEvent.press(summary.getByTestId('run-summary-continue'));
  expect(onContinue).toHaveBeenCalledTimes(1);
  expect(summary.getByText('Continue with the next step')).toBeTruthy();

  live.beginRun('c4');
  live.endStep('c4', live.startStep('c4', 'Writing all files'), { ok: true });
  live.endRun('c4');
  const clean = rtl.render(React.createElement(RunSummaryCard, { runKey: 'c4', onContinue }));
  expect(clean.queryByTestId('run-summary-continue')).toBeNull();
});
