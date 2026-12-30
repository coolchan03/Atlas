/** Hypothesis Lab rendered flow: protocol lock, CSV import, test, report, reproduce, paper test controls and ledger. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack, navigate: jest.fn() }),
}));

import { HypothesisLabScreen } from '../../../src/hypothesis/HypothesisLabScreen';
import { initialHypothesisData, useHypothesisStore } from '../../../src/hypothesis/store';

function pad(n: number): string { return String(n).padStart(2, '0'); }
function monthDate(i: number): string { return `${2020 + Math.floor(i / 12)}-${pad((i % 12) + 1)}-01`; }
function tradingCsv(rows = 60): string {
  const lines = ['date,spread,momentum,ret,available'];
  for (let i = 0; i < rows; i++) {
    const spread = Math.sin(i * 0.7) + i * 0.01;
    const momentum = Math.cos(i * 0.4);
    const ret = 0.002 + (spread > 0 ? 0.012 : -0.011) + 0.0007 * Math.sin(i * 2.3);
    lines.push(`${monthDate(i)},${spread.toFixed(4)},${momentum.toFixed(4)},${ret.toFixed(5)},${monthDate(i)}`);
  }
  return `${lines.join('\n')}\n`;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  useHypothesisStore.setState(initialHypothesisData());
  mockGoBack.mockClear();
});

describe('HypothesisLabScreen', () => {
  it('locks a protocol, imports data, runs a test, edits and reproduces the report, and works the paper ledger', async () => {
    const screen = render(<HypothesisLabScreen />);
    expect(screen.getByText('Statistics and Hypothesis Lab')).toBeTruthy();
    fireEvent.press(screen.getByTestId('hypothesis-tab-protocol'));
    await waitFor(() => expect(screen.getByTestId('hypothesis-protocol-tab')).toBeTruthy());

    // Protocol gate: empty protocol cannot lock; template fills the fields; lock; edit without changes keeps version 1.
    fireEvent.press(screen.getByTestId('hypothesis-lock'));
    expect(screen.getByTestId('hypothesis-protocol-error').props.children).toMatch(/Complete every protocol field/);
    fireEvent.press(screen.getByTestId('hypothesis-template-term-spread'));
    expect(screen.getByTestId('hypothesis-field-title').props.value).toMatch(/Term spread/);
    expect(screen.getByTestId('hypothesis-field-successCriteria').props.value).toMatch(/Out-of-sample RMSE/);
    fireEvent.press(screen.getByTestId('hypothesis-baseline-ridge'));
    fireEvent.press(screen.getByTestId('hypothesis-lock'));
    expect(screen.getByTestId('hypothesis-protocol-notice').props.children).toMatch(/Protocol locked at version 1/);
    expect(screen.getByTestId('hypothesis-locked')).toBeTruthy();
    expect(screen.queryByTestId('hypothesis-lock')).toBeNull();
    fireEvent.press(screen.getByTestId('hypothesis-edit-protocol'));
    expect(screen.getByTestId('hypothesis-revision-note')).toBeTruthy();
    fireEvent.press(screen.getByTestId('hypothesis-lock'));
    expect(screen.getByTestId('hypothesis-protocol-notice').props.children).toMatch(/Protocol locked at version 1/);
    expect(useHypothesisStore.getState().protocol?.version).toBe(1);

    // Data tab: source fields, pasted CSV, import and column summary.
    fireEvent.press(screen.getByTestId('hypothesis-tab-data'));
    fireEvent.press(screen.getByTestId('hypothesis-source-notes'));
    fireEvent.changeText(screen.getByTestId('hypothesis-source-asOf'), '2026-01-01');
    fireEvent.changeText(screen.getByTestId('hypothesis-csv-text'), tradingCsv());
    fireEvent.press(screen.getByTestId('hypothesis-import-csv'));
    await waitFor(() => expect(screen.getByTestId('hypothesis-dataset')).toBeTruthy());
    expect(screen.getByText('60 rows, 5 columns, 0 missing cells (0%).')).toBeTruthy();
    expect(screen.getByTestId('hypothesis-data-hash').props.children.join('')).toMatch(/SHA-256: [a-f0-9]{64}/);
    expect(screen.queryByTestId('hypothesis-data-error')).toBeNull();

    // Test tab: defaults follow the data and protocol, then run and land on the report.
    fireEvent.press(screen.getByTestId('hypothesis-tab-test'));
    await waitFor(() => expect(screen.getByTestId('hypothesis-run')).toBeTruthy());
    expect(useHypothesisStore.getState().config).toMatchObject({ target: 'ret', features: ['spread', 'momentum'], baseline: 'ridge', availabilityColumn: 'available' });
    expect(screen.getByTestId('hypothesis-target-ret').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('hypothesis-feature-spread').props.accessibilityState.selected).toBe(true);
    fireEvent.press(screen.getByTestId('hypothesis-feature-momentum'));
    expect(useHypothesisStore.getState().config?.features).toEqual(['spread']);
    fireEvent.press(screen.getByTestId('hypothesis-feature-momentum'));
    expect(useHypothesisStore.getState().config?.features).toEqual(['spread', 'momentum']);

    fireEvent.press(screen.getByTestId('hypothesis-run'));
    await waitFor(() => expect(screen.getByTestId('hypothesis-report-tab')).toBeTruthy());
    expect(screen.getByTestId('hypothesis-verdict')).toBeTruthy();
    expect(screen.getByTestId('hypothesis-split-train')).toBeTruthy();
    expect(screen.getByTestId('hypothesis-split-validation')).toBeTruthy();
    expect(screen.getByTestId('hypothesis-split-holdout')).toBeTruthy();
    expect(screen.getByTestId('hypothesis-trading')).toBeTruthy();
    expect(screen.getByText(/Paper backtest only/)).toBeTruthy();
    expect(screen.getAllByText(/No order was sent/).length).toBeGreaterThan(0);
    expect(screen.getByTestId('hypothesis-manifest')).toBeTruthy();
    expect(screen.getByTestId('hypothesis-sensitivity')).toBeTruthy();
    expect(screen.getByTestId('hypothesis-warnings')).toBeTruthy();
    expect(useHypothesisStore.getState().runs).toHaveLength(1);

    fireEvent.changeText(screen.getByTestId('hypothesis-report-text'), 'My own report words. A failed hypothesis is useful.');
    expect(useHypothesisStore.getState().runs[0].reportDraft).toBe('My own report words. A failed hypothesis is useful.');
    expect(useHypothesisStore.getState().runs[0].result.report).toMatch(/# Term spread/);
    fireEvent.press(screen.getByTestId('hypothesis-reproduce'));
    await waitFor(() => expect(screen.getByTestId('hypothesis-report-notice').props.children).toMatch(/Reproduced/));
    fireEvent.press(screen.getByTestId('hypothesis-export'));
    expect(screen.getByTestId('hypothesis-report-notice')).toBeTruthy();
    // Typing a run name with a space keeps the space while editing; the saved name is trimmed.
    fireEvent.changeText(screen.getByTestId('hypothesis-run-name'), 'My saved run ');
    expect(screen.getByTestId('hypothesis-run-name').props.value).toBe('My saved run ');
    expect(useHypothesisStore.getState().runs[0].name).toBe('My saved run');
    fireEvent(screen.getByTestId('hypothesis-run-name'), 'blur');
    expect(screen.getByTestId('hypothesis-run-name').props.value).toBe('My saved run');

    // Start a paper test from the saved run; it stays off until opted in.
    fireEvent.press(screen.getByTestId('hypothesis-start-paper'));
    await waitFor(() => expect(screen.getByTestId('hypothesis-paper-tab')).toBeTruthy());
    expect(useHypothesisStore.getState().paperExperiments).toHaveLength(1);
    expect(screen.getByTestId('hypothesis-paper-only').props.children).toBeTruthy();
    expect(screen.getByTestId('hypothesis-paper-experiment')).toBeTruthy();
    expect(useHypothesisStore.getState().schedule.enabled).toBe(false);

    fireEvent(screen.getByTestId('hypothesis-paper-enabled'), 'valueChange', true);
    expect(useHypothesisStore.getState().schedule).toMatchObject({ enabled: true, paused: false });
    expect(screen.getByTestId('hypothesis-paper-schedule-mode').props.children).toMatch(/does not run it in the background/);
    fireEvent.changeText(screen.getByTestId('hypothesis-schedule-time'), '25:99');
    expect(screen.getByTestId('hypothesis-schedule-time-error')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('hypothesis-schedule-time'), '09:00');
    expect(screen.queryByTestId('hypothesis-schedule-time-error')).toBeNull();
    fireEvent.changeText(screen.getByTestId('hypothesis-schedule-timezone'), 'Not/AZone');
    expect(screen.getByTestId('hypothesis-schedule-timezone-error')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('hypothesis-schedule-timezone'), 'UTC');
    expect(screen.queryByTestId('hypothesis-schedule-timezone-error')).toBeNull();
    expect(screen.getByTestId('hypothesis-paper-pause').props.accessibilityLabel).toBe('Pause schedule');
    fireEvent.press(screen.getByTestId('hypothesis-paper-pause'));
    expect(useHypothesisStore.getState().schedule.paused).toBe(true);
    expect(screen.getByTestId('hypothesis-paper-pause').props.accessibilityLabel).toBe('Resume schedule');
    fireEvent.press(screen.getByTestId('hypothesis-paper-pause'));
    expect(useHypothesisStore.getState().schedule.paused).toBe(false);
    fireEvent.press(screen.getByTestId('hypothesis-paper-stop'));
    expect(useHypothesisStore.getState().schedule).toMatchObject({ enabled: false, paused: false });
    expect(screen.queryByTestId('hypothesis-paper-pause')).toBeNull();

    // Manual paper evaluation: two predictions, duplicates blocked, truth scored only when available.
    fireEvent.changeText(screen.getByTestId('hypothesis-paper-run-date'), '2026-01-10');
    fireEvent.changeText(screen.getByTestId('hypothesis-paper-observations'), 'date,spread,momentum\n2026-01-05,1.0,0.5\n2026-01-06,1.2,0.4\n');
    fireEvent.press(screen.getByTestId('hypothesis-paper-run'));
    await waitFor(() => expect(screen.getByTestId('hypothesis-paper-notice').props.children).toBe('Paper ledger: added 2 predictions and 0 scores.'));
    expect(screen.getByTestId('hypothesis-ledger-2026-01-05')).toBeTruthy();
    expect(screen.getByTestId('hypothesis-ledger-2026-01-06')).toBeTruthy();
    expect(screen.getByText(/Predictions 2 \| settled 0 \| waiting 2/)).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('hypothesis-paper-truth'), 'date,available,ret\n2026-01-05,2026-01-15,0.02\n');
    fireEvent.press(screen.getByTestId('hypothesis-paper-run'));
    await waitFor(() => expect(screen.getByTestId('hypothesis-paper-notice').props.children).toBe('Paper ledger: added 0 predictions and 0 scores.'));
    expect(screen.getAllByTestId('hypothesis-paper-reason').map((node) => node.props.children).join(' ')).toMatch(/not available until 2026-01-15/);
    expect(useHypothesisStore.getState().ledger.filter((e) => e.type === 'score')).toHaveLength(0);

    fireEvent.changeText(screen.getByTestId('hypothesis-paper-run-date'), '2026-01-20');
    fireEvent.changeText(screen.getByTestId('hypothesis-paper-truth'), 'date,available,ret\n2026-01-05,2026-01-15,0.02\n');
    fireEvent.press(screen.getByTestId('hypothesis-paper-run'));
    await waitFor(() => expect(screen.getByTestId('hypothesis-paper-notice').props.children).toBe('Paper ledger: added 0 predictions and 1 score.'));
    expect(screen.getByText(/Predictions 2 \| settled 1 \| waiting 1/)).toBeTruthy();
    expect(screen.getByText(/Actual 0.0200 \| error/)).toBeTruthy();
    expect(useHypothesisStore.getState().ledger.filter((e) => e.type === 'score')).toHaveLength(1);
    expect(useHypothesisStore.getState().ledger.filter((e) => e.type === 'prediction')).toHaveLength(2);
  }, 30000);

  it('renders embedded with a project id, shows honest CSV errors and an empty paper test note', async () => {
    await AsyncStorage.clear();
    useHypothesisStore.setState(initialHypothesisData());
    const screen = render(<HypothesisLabScreen embedded projectId="p1" />);
    expect(screen.queryByText('Statistics and Hypothesis Lab')).toBeNull();
    expect(screen.getByTestId('hypothesis-lab-p1')).toBeTruthy();
    fireEvent.press(screen.getByTestId('hypothesis-tab-data'));
    fireEvent.changeText(screen.getByTestId('hypothesis-csv-text'), 'PK\u0003\u0004binary');
    fireEvent.press(screen.getByTestId('hypothesis-import-csv'));
    expect(screen.getByTestId('hypothesis-data-error').props.children).toMatch(/XLSX files cannot be read/);
    fireEvent.press(screen.getByTestId('hypothesis-tab-test'));
    expect(screen.getByText(/Import a CSV file first/)).toBeTruthy();
    fireEvent.press(screen.getByTestId('hypothesis-tab-report'));
    expect(screen.getByText(/No saved runs yet/)).toBeTruthy();
    fireEvent.press(screen.getByTestId('hypothesis-tab-paper'));
    expect(screen.getByText(/It needs one finished test run first/)).toBeTruthy();
  });
});
