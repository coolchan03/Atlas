/** AG-004 / AG-014: CapabilityPanel shows runtime truth, not only static platform support, and states Android scope. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';
import type { OperationId } from '../../../src/platform/capabilities';
import type { RuntimeCapabilityFacts } from '../../../src/platform/runtimeTruth';

function renderPanel(target: 'android' | 'windows' | 'web', facts: Partial<Record<OperationId, RuntimeCapabilityFacts>>) {
  installNativeBoundary({ fs: true });
  const { render } = requireRTL();
  const React = require('react');
  const { CapabilityPanel } = require('../../../src/workcenter/CapabilityPanel');
  return render(React.createElement(CapabilityPanel, { target, facts }));
}

describe('CapabilityPanel runtime truth (AG-014)', () => {
  it('shows missing OCR pack, denied microphone, degraded screen control and last success separately', () => {
    const screen = renderPanel('windows', {
      'ocr-engine': { installed: false, probeAttempted: true, probeSucceeded: false },
      microphone: { permissionGranted: false },
      'screen-control': {
        installed: true,
        permissionGranted: true,
        probeAttempted: true,
        probeSucceeded: true,
        lastSuccessAt: '2026-12-24T10:00:00.000Z',
        degradedReason: 'The desktop host connection is slow.',
      },
    });
    expect(screen.getByTestId('capability-panel')).toBeTruthy();
    expect(screen.getByTestId('capability-runtime-section')).toBeTruthy();

    expect(screen.getByTestId('capability-runtime-status-ocr-engine')).toHaveTextContent('Needs setup');
    expect(screen.getByTestId('capability-runtime-reason-ocr-engine')).toHaveTextContent(/Windows OCR|vision model/);
    expect(screen.getByTestId('capability-runtime-detail-ocr-engine')).toHaveTextContent(/Installed: no/);

    expect(screen.getByTestId('capability-runtime-status-microphone')).toHaveTextContent('Needs permission');
    expect(screen.getByTestId('capability-runtime-detail-microphone')).toHaveTextContent(/Permission: no/);
    expect(screen.getByTestId('capability-runtime-reason-microphone')).toHaveTextContent(/microphone access/i);

    expect(screen.getByTestId('capability-runtime-status-screen-control')).toHaveTextContent('Runtime degraded');
    expect(screen.getByTestId('capability-runtime-reason-screen-control')).toHaveTextContent(/connection is slow/);
    expect(screen.getByTestId('capability-runtime-detail-screen-control')).toHaveTextContent(/Last success: 2026-12-24T10:00:00.000Z/);
    expect(screen.getByTestId('capability-runtime-detail-screen-control')).toHaveTextContent(/Installed: yes/);
  });

  it('shows not checked yet for missing probe facts and never labels them ready', () => {
    const screen = renderPanel('android', {
      microphone: {},
      'ocr-engine': { installed: true },
    });
    expect(screen.getByTestId('capability-runtime-status-microphone')).toHaveTextContent('Not checked yet');
    expect(screen.getByTestId('capability-runtime-reason-microphone')).toHaveTextContent(/Permission has not been checked/i);
    expect(screen.getByTestId('capability-runtime-status-ocr-engine')).toHaveTextContent('Not checked yet');
    expect(screen.getByTestId('capability-runtime-reason-ocr-engine')).toHaveTextContent(/runtime check has not run/i);
    expect(screen.getByTestId('capability-runtime-detail-ocr-engine')).toHaveTextContent(/Last success: not recorded yet/);
    expect(screen.queryByTestId('capability-runtime-status-ocr-engine')).not.toHaveTextContent('Ready now');
    expect(screen.queryByTestId('capability-runtime-screen-control')).toBeNull();
  });

  it('shows Ready now only after permission and probe facts are both present', () => {
    const screen = renderPanel('android', {
      microphone: { permissionGranted: true },
      'ocr-engine': { installed: true, probeAttempted: true, probeSucceeded: true, lastSuccessAt: '2026-12-24T11:00:00.000Z' },
    });
    expect(screen.getByTestId('capability-runtime-status-microphone')).toHaveTextContent('Ready now');
    expect(screen.getByTestId('capability-runtime-status-ocr-engine')).toHaveTextContent('Ready now');
    expect(screen.getByTestId('capability-runtime-detail-ocr-engine')).toHaveTextContent(/Last success: 2026-12-24T11:00:00.000Z/);
  });

  it('discloses the Android Agent Mode scope and limitation in the capability panel', () => {
    const screen = renderPanel('android', { microphone: { permissionGranted: false } });
    const scope = screen.getByTestId('capability-agent-scope');
    expect(scope).toHaveTextContent(/cannot control other installed apps/i);
    expect(scope).toHaveTextContent(/never requests AccessibilityService/i);
    expect(scope).toHaveTextContent(/Nothing is sent until you pick an app and press Send/i);
    expect(scope).toHaveTextContent(/share sheet/i);
  });
});
