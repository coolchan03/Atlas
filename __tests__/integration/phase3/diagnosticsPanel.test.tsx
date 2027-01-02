/** Diagnostics panel renders all sections, shows the last check, and copies redacted details. */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { DiagnosticsPanel } from '../../../src/diagnostics/DiagnosticsPanel';
import { buildDiagnosticsSnapshot } from '../../../src/diagnostics/diagnosticsCenter';
import { shareItem } from '../../../src/utils/shareItem';

jest.mock('../../../src/utils/shareItem', () => ({ shareItem: jest.fn(async () => true) }));

it('shows diagnostics sections and copies a redacted diagnostic preview', async () => {
  const snapshot = buildDiagnosticsSnapshot({
    target: 'windows', checkedAt: '2026-12-27T12:00:00.000Z', lastSuccessfulCheck: '2026-12-27T12:00:00.000Z',
    model: { loaded: false }, tools: { ready: 3, needsSetup: 1, unsupported: 0 },
    storage: { freeBytes: 2 * 1024 ** 3, probeOk: true }, database: { open: false, integrityOk: null },
    memory: { usedMB: 64, limitMB: 512 }, exportCheck: { writable: true },
    recentFailures: ['token: sk-hidden12345678 in /Users/sam/Secret/plan.txt'],
  });
  const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const view = render(<DiagnosticsPanel gather={async () => snapshot} />);
  await waitFor(() => expect(view.getByTestId('diagnostics-preview')).toBeTruthy());
  expect(view.getByText('Model engines: Warning')).toBeTruthy();
  expect(view.getByTestId('diagnostic-tools')).toBeTruthy();
  expect(view.getByTestId('diagnostic-storage')).toBeTruthy();
  expect(view.getByTestId('diagnostic-database')).toBeTruthy();
  expect(view.getByTestId('diagnostic-memory')).toBeTruthy();
  expect(view.getByTestId('diagnostic-export')).toBeTruthy();
  expect(view.getByTestId('diagnostic-failures')).toBeTruthy();
  expect(view.getByTestId('diagnostics-last-check').props.children).toContain('2026-12-27T12:00:00.000Z');

  fireEvent.press(view.getByTestId('diagnostics-copy'));
  expect(copy).toHaveBeenCalledTimes(1);
  const copied = copy.mock.calls[0][0] as string;
  expect(copied).toContain('Step: Settings > Diagnostics');
  expect(copied).toContain('Error code: diagnostics-engines');
  expect(copied).not.toContain('sk-hidden12345678');
  expect(copied).not.toContain('/Users/sam');
  expect(view.getByTestId('diagnostics-copied').props.children).toBe('Diagnostic details copied (redacted).');

  fireEvent.press(view.getByTestId('diagnostics-share'));
  await waitFor(() => expect(shareItem).toHaveBeenCalledTimes(1));
  const sharedText = (shareItem as jest.Mock).mock.calls[0][0].text as string;
  expect(sharedText).toContain('Atlantis diagnostics');
  expect(sharedText).not.toContain('sk-hidden12345678');
  expect(sharedText).not.toContain('/Users/sam');
  expect(view.getByTestId('diagnostics-shared').props.children).toContain('share sheet');
  copy.mockRestore();
});
