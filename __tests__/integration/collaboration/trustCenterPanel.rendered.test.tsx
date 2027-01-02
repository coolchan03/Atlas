/** Trust center: policy, permissions, honest identity/evidence states, measured-only performance and redacted audit export. */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { TrustCenterPanel } from '../../../src/components/collaboration/TrustCenterPanel';
import { getIdentityStatus } from '../../../src/admin/identity';
import { summarizePerformanceSamples, type PerformanceSample } from '../../../src/admin/performance';
import { EMPTY_ADMIN_POLICY } from '../../../src/admin/policy';

beforeEach(() => jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined));
afterEach(() => (Clipboard.setString as jest.Mock).mockRestore());

it('shows honest empty evidence, not-configured identity and no invented performance', () => {
  const view = render(<TrustCenterPanel now={1_700_000_000_000} />);
  expect(view.getByTestId('trust-policy-status')).toHaveTextContent(/Offline-only: off/);
  expect(view.getByTestId('trust-permissions')).toHaveTextContent(/viewer: read/);
  expect(view.getByTestId('trust-data-handling')).toHaveTextContent(/stay on this device/);
  expect(view.getByTestId('trust-identity-sso')).toHaveTextContent(/not-configured/);
  expect(view.getByTestId('trust-identity-scim')).toHaveTextContent(/not-configured/);
  for (const platform of ['android', 'windows', 'web']) {
    expect(view.getByTestId(`trust-evidence-${platform}`)).toHaveTextContent(/not-run/);
  }
  expect(view.getByTestId('trust-performance-empty')).toHaveTextContent(/No measured samples yet/);
  expect(view.queryByTestId('trust-performance-measured')).toBeNull();
});

it('renders read-only current evidence as not run and synthetic pass data as passed', () => {
  const android = require('../../../docs/release-evidence/android.json');
  const current = render(<TrustCenterPanel evidence={{ android }} />);
  expect(current.getByTestId('trust-evidence-android')).toHaveTextContent(/not-run/);
  expect(current.getByTestId('trust-evidence-android')).toHaveTextContent(/Version: 0\.616/);
  expect(current.getByTestId('trust-evidence-note')).toHaveTextContent(/not ready/);

  const pass = (platform: string) => ({
    version: '0.613', testedDevices: [{ platform, device: 'Synthetic test device', result: 'pass' }], checks: { deviceTests: 'pass' },
  });
  const synthetic = render(<TrustCenterPanel evidence={{ android: pass('android'), windows: pass('windows'), web: pass('web') }} />);
  for (const platform of ['android', 'windows', 'web']) {
    expect(synthetic.getByTestId(`trust-evidence-${platform}`)).toHaveTextContent(/passed/);
  }
  expect(synthetic.getByTestId('trust-evidence-note')).toHaveTextContent(/Device evidence is recorded for every platform/);
});

it('shows measured aggregates when samples are supplied and adapter-ready identity without claiming live SSO', () => {
  const samples: PerformanceSample[] = [
    { kind: 'coldStart', durationMs: 100, at: 1 }, { kind: 'coldStart', durationMs: 300, at: 2 },
    { kind: 'firstToken', durationMs: 80, at: 3 }, { kind: 'toolLatency', durationMs: 12, at: 4 },
  ];
  const identity = getIdentityStatus({ ssoConfigured: true, directoryAdapter: { id: 'test-directory', listUsers: async () => [] } });
  const view = render(<TrustCenterPanel performance={summarizePerformanceSamples(samples)} identity={identity} />);
  expect(view.getByTestId('trust-performance-measured')).toHaveTextContent(/Cold start: 2 samples, mean 200\.0 ms/);
  expect(view.getByTestId('trust-performance-measured')).toHaveTextContent(/First token: 1 sample, mean 80\.0 ms/);
  expect(view.queryByTestId('trust-performance-empty')).toBeNull();
  expect(view.getByTestId('trust-identity-sso')).toHaveTextContent(/adapter-ready/);
  expect(view.getByTestId('trust-identity-sso')).toHaveTextContent(/No live sign-in has been verified/);
  expect(view.getByTestId('trust-identity-scim')).toHaveTextContent(/not-configured/);
});

it('copies a redacted audit export and applies policy status', () => {
  const view = render(
    <TrustCenterPanel
      now={1_700_000_000_000}
      policy={{ ...EMPTY_ADMIN_POLICY, offlineOnly: true, requireApprovalForExternalSend: true }}
      auditEntries={[{ id: 'a1', spaceId: 's1', actorId: 'sam@example.com', action: 'note', at: 1, details: 'password=topsecret Authorization: Bearer sk-secretvalue123456' }]}
    />
  );
  expect(view.getByTestId('trust-policy-status')).toHaveTextContent(/Offline-only: on/);
  expect(view.getByTestId('trust-policy-status')).toHaveTextContent(/External sends need approval: yes/);
  fireEvent.press(view.getByTestId('trust-audit-copy'));
  const audit = (Clipboard.setString as jest.Mock).mock.calls[0][0] as string;
  expect(audit).toContain('"generatedAt": "2023-11-14T22:13:20.000Z"');
  expect(audit).not.toContain('topsecret');
  expect(audit).not.toContain('sk-secretvalue123456');
  expect(audit).not.toContain('sam@example.com');
  expect(audit).toContain('"offlineOnly": true');
});
