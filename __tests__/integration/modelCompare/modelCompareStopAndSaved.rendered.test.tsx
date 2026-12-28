/** Model comparison: stop failures stay visible and block a new benchmark until termination is confirmed; all saved reports show. */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ModelCompareScreen } from '../../../src/modelCompare/ModelCompareScreen';
import { compareModels } from '../../../src/modelCompare/engine';
import { BUILTIN_FIXTURES } from '../../../src/modelCompare/fixtures';
import { toCompareModel } from '../../../src/modelCompare/models';
import { resetModelCompareForTests, saveComparisonReport } from '../../../src/modelCompare/store';
import type { CompareFixture, CompareRunner } from '../../../src/modelCompare/types';
import { useAppStore } from '../../../src/stores/appStore';

const ALPHA = { id: 'alpha', name: 'Alpha 3B', author: 'Atlas', filePath: '/models/alpha.gguf', fileName: 'alpha-3b-Q4_K_M.gguf', fileSize: 2 * 1024 ** 3, quantization: 'Q4_K_M', downloadedAt: '2026-12-26T00:00:00Z', engine: 'llama' };
const BETA = { id: 'beta', name: 'Beta 7B', author: 'Atlas', filePath: '/models/beta.gguf', fileName: 'beta-7b-Q4_0.gguf', fileSize: 4 * 1024 ** 3, quantization: 'Q4_0', downloadedAt: '2026-12-26T00:00:00Z', engine: 'llama' };

const RIGHT: Record<string, string> = {
  'factual-capital': 'Canberra', arithmetic: '391', logic: 'Yes.', 'instruction-json': '{"status":"ok","count":3}',
  'structured-tool': '{"tool":"calculator","arguments":{"expression":"6*7"}}',
};

function makeRunner(overrides: Partial<CompareRunner> = {}): CompareRunner {
  return {
    checkMemory: jest.fn(async () => ({ canLoad: true, severity: 'safe', availableMemoryGB: 8, requiredMemoryGB: 2 })),
    load: jest.fn(async () => ({ loadMs: 120, backend: 'CPU (llama)' })),
    generate: jest.fn(async (_model, fixture: CompareFixture) => ({ text: RIGHT[fixture.id] ?? 'ok', wallMs: 500, completionTokens: 20 })),
    stop: jest.fn(async () => undefined),
    unload: jest.fn(async () => undefined),
    deviceInfo: jest.fn(async () => ({ platform: 'android', totalRamGB: 8 })),
    ...overrides,
  };
}

async function pick(view: ReturnType<typeof render>, a: string, b: string): Promise<void> {
  fireEvent.press(view.getByTestId(`compare-pick-a-${a}`));
  fireEvent.press(view.getByTestId(`compare-pick-b-${b}`));
}

beforeEach(async () => {
  await AsyncStorage.clear();
  await resetModelCompareForTests();
  useAppStore.setState({ downloadedModels: [ALPHA, BETA] as never });
});

afterEach(() => {
  useAppStore.setState({ downloadedModels: [] as never });
});

describe('ModelCompareScreen stop checks and saved reports', () => {
  it('shows all retained saved comparisons, not only five', async () => {
    const builder = makeRunner();
    for (let i = 0; i < 7; i += 1) {
      const report = await compareModels({
        models: [toCompareModel(ALPHA as never), toCompareModel(BETA as never)],
        fixtures: [BUILTIN_FIXTURES[0]],
        runner: builder,
        now: () => 1_800_000_000_000 + i * 1000,
        makeId: () => `saved-${i}`,
      });
      await saveComparisonReport(report);
    }
    const view = render(<ModelCompareScreen runner={makeRunner()} />);
    await waitFor(() => expect(view.getByTestId('compare-saved-list')).toBeTruthy());
    expect(view.getAllByTestId(/^compare-report-/)).toHaveLength(7);
  });

  it('keeps a stop failure visible and refuses another benchmark until the stop is confirmed', async () => {
    let release: (() => void) | null = null;
    let stopCalls = 0;
    const stop = jest.fn(async () => {
      stopCalls += 1;
      if (stopCalls === 1) throw new Error('engine busy');
      release?.();
    });
    const runner = makeRunner({
      generate: jest.fn(async (model, fixture: CompareFixture) => {
        if (model.id === 'alpha' && fixture.id === 'factual-capital' && stopCalls === 0) {
          await new Promise<void>((resolve) => { release = resolve; });
        }
        return { text: 'Canberra', wallMs: 300, completionTokens: 10 };
      }),
      stop,
    });
    const view = render(<ModelCompareScreen runner={runner} />);
    await pick(view, 'alpha', 'beta');
    fireEvent.press(view.getByTestId('compare-run'));
    await waitFor(() => expect(runner.generate).toHaveBeenCalledTimes(1));
    fireEvent.press(view.getByTestId('compare-cancel'));

    await waitFor(() => expect(view.getByTestId('compare-stop-error').props.children).toMatch(/engine busy/));
    expect(view.getByTestId('compare-stop-retry')).toBeTruthy();
    expect(view.getByTestId('compare-run').props.accessibilityState.disabled).toBe(true);

    // A press on Run must not start another benchmark while termination is unconfirmed.
    fireEvent.press(view.getByTestId('compare-run'));
    expect(runner.load).toHaveBeenCalledTimes(1);

    fireEvent.press(view.getByTestId('compare-stop-retry'));
    await waitFor(() => expect(view.queryByTestId('compare-stop-error')).toBeNull());
    await waitFor(() => expect(view.getByTestId('compare-cancelled')).toBeTruthy());
    await waitFor(() => expect(view.getByTestId('compare-run').props.accessibilityState.disabled).toBe(false));
    expect(stop.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(view.getByTestId('compare-status').props.children).toMatch(/Partial report saved/);
  });

  it('keeps the new-benchmark block after the run finishes until a stop attempt succeeds', async () => {
    let fail = true;
    const gate: { release?: () => void } = {};
    const stop = jest.fn(async () => { if (fail) throw new Error('still loaded'); });
    const runner = makeRunner({
      stop,
      generate: jest.fn(async () => {
        if (fail) await new Promise<void>((resolve) => { gate.release = resolve; });
        return { text: 'Canberra', wallMs: 100, completionTokens: 5 };
      }),
    });
    const view = render(<ModelCompareScreen runner={runner} />);
    await pick(view, 'alpha', 'beta');
    fireEvent.press(view.getByTestId('compare-run'));
    await waitFor(() => expect(runner.generate).toHaveBeenCalledTimes(1));
    fireEvent.press(view.getByTestId('compare-cancel'));
    await waitFor(() => expect(view.getByTestId('compare-stop-error').props.children).toMatch(/still loaded/));

    // Let the run finish on its own; the block must remain because the stop was never confirmed.
    fail = false;
    gate.release?.();
    await waitFor(() => expect(view.getByTestId('compare-cancelled')).toBeTruthy());
    expect(view.getByTestId('compare-stop-retry')).toBeTruthy();
    expect(view.getByTestId('compare-run').props.accessibilityState.disabled).toBe(true);

    fireEvent.press(view.getByTestId('compare-stop-retry'));
    await waitFor(() => expect(view.queryByTestId('compare-stop-error')).toBeNull());
    await waitFor(() => expect(view.getByTestId('compare-run').props.accessibilityState.disabled).toBe(false));
  });
});
