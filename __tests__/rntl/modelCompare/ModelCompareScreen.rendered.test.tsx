/** Rendered manual model comparison flow: empty state, pick two models, side-by-side answers, errors, cancel, saved report. */
import React from 'react';
import { Clipboard } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ModelCompareScreen } from '../../../src/modelCompare/ModelCompareScreen';
import { resetModelCompareForTests } from '../../../src/modelCompare/store';
import { BUILTIN_FIXTURES } from '../../../src/modelCompare/fixtures';
import type { CompareFixture, CompareRunner } from '../../../src/modelCompare/types';
import { useAppStore } from '../../../src/stores/appStore';

const ALPHA = { id: 'alpha', name: 'Alpha 3B', author: 'Atlas', filePath: '/models/alpha.gguf', fileName: 'alpha-3b-Q4_K_M.gguf', fileSize: 2 * 1024 ** 3, quantization: 'Q4_K_M', downloadedAt: '2026-12-26T00:00:00Z', engine: 'llama' };
const BETA = { id: 'beta', name: 'Beta 7B', author: 'Atlas', filePath: '/models/beta.gguf', fileName: 'beta-7b-Q4_0.gguf', fileSize: 4 * 1024 ** 3, quantization: 'Q4_0', downloadedAt: '2026-12-26T00:00:00Z', engine: 'llama' };
const BROKEN = { id: 'broken', name: 'Broken 1B', author: 'Atlas', filePath: '/models/broken.gguf', fileName: 'broken.gguf', fileSize: 1024 ** 3, quantization: 'Q4_0', downloadedAt: '2026-12-26T00:00:00Z', engine: 'llama' };

const RIGHT: Record<string, string> = {
  'factual-capital': 'Canberra', arithmetic: '391', logic: 'Yes.', 'instruction-json': '{"status":"ok","count":3}',
  'structured-tool': '{"tool":"calculator","arguments":{"expression":"6*7"}}',
};

function setModels(models: unknown[]): void {
  useAppStore.setState({ downloadedModels: models as never });
}

function makeRunner(overrides: Partial<CompareRunner> = {}): CompareRunner {
  return {
    checkMemory: jest.fn(async (model) => (model.id === 'big'
      ? { canLoad: false, severity: 'blocked', availableMemoryGB: 4, requiredMemoryGB: 9 }
      : { canLoad: true, severity: 'safe', availableMemoryGB: 8, requiredMemoryGB: 2 })),
    load: jest.fn(async (model) => {
      if (model.id === 'broken') throw new Error('unknown model architecture: mamba');
      return { loadMs: 120, backend: 'CPU (llama)' };
    }),
    generate: jest.fn(async (model, fixture: CompareFixture) => {
      if (model.id === 'alpha') return { text: RIGHT[fixture.id] ?? 'ok', wallMs: 500, completionTokens: 20 };
      return { text: fixture.id === 'factual-capital' ? 'Sydney' : (RIGHT[fixture.id] ?? 'ok'), wallMs: 800, completionTokens: 16 };
    }),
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
  setModels([ALPHA, BETA, BROKEN]);
});

afterEach(() => {
  setModels([]);
});

describe('ModelCompareScreen', () => {
  it('shows an honest empty state with fewer than two local models', async () => {
    setModels([]);
    const onOpenModels = jest.fn();
    const view = render(<ModelCompareScreen onOpenModels={onOpenModels} />);
    expect(view.getByTestId('model-compare-empty')).toBeTruthy();
    expect(view.getByText(/No local text models are installed now/)).toBeTruthy();
    fireEvent.press(view.getByTestId('compare-open-models'));
    expect(onOpenModels).toHaveBeenCalledTimes(1);
    await act(async () => { setModels([ALPHA]); });
    expect(view.getByText(/One local text model is installed now/)).toBeTruthy();
  });

  it('does not offer a models button when no callback is wired, and hides Back when embedded', () => {
    setModels([ALPHA]);
    const view = render(<ModelCompareScreen embedded />);
    expect(view.queryByTestId('compare-open-models')).toBeNull();
    expect(view.getByText(/One local text model is installed now/)).toBeTruthy();
    expect(view.getByText(/Open the Models hub from the main menu/)).toBeTruthy();
    expect(view.queryByLabelText('Back')).toBeNull();
    expect(view.getByTestId('model-compare-screen')).toBeTruthy();
  });

  it('runs two selected models on the same prompts and shows answers, checks, speed and memory side by side', async () => {
    const runner = makeRunner();
    const copied = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined as never);
    const view = render(<ModelCompareScreen runner={runner} />);
    await pick(view, 'alpha', 'beta');
    fireEvent.press(view.getByTestId('compare-run'));
    await waitFor(() => expect(view.getByTestId('compare-results')).toBeTruthy());
    const alpha = within(view.getByTestId('compare-model-0'));
    const beta = within(view.getByTestId('compare-model-1'));
    expect(alpha.getByText('Compatible on this device')).toBeTruthy();
    expect(beta.getByText('Compatible on this device')).toBeTruthy();
    expect(alpha.getByText('Alpha 3B')).toBeTruthy();
    expect(beta.getByText('Beta 7B')).toBeTruthy();
    expect(alpha.getByText(/40\.0 tokens\/s/)).toBeTruthy();
    expect(beta.getByText(/20\.0 tokens\/s/)).toBeTruthy();
    expect(alpha.getByText(/about 3\.00 GB estimated from the file size/)).toBeTruthy();
    expect(within(view.getByTestId('compare-result-0-factual-capital')).getByText('Canberra')).toBeTruthy();
    expect(within(view.getByTestId('compare-check-0-factual-capital')).getByText(/^PASS/)).toBeTruthy();
    expect(within(view.getByTestId('compare-result-1-factual-capital')).getByText('Sydney')).toBeTruthy();
    expect(within(view.getByTestId('compare-check-1-factual-capital')).getByText(/^FAIL/)).toBeTruthy();
    expect(view.getByTestId('compare-device-note')).toBeTruthy();
    expect(runner.load).toHaveBeenCalledTimes(2);
    expect(runner.generate).toHaveBeenCalledTimes(BUILTIN_FIXTURES.length * 2);
    expect(runner.unload).toHaveBeenCalledTimes(2);
    expect(runner.stop).not.toHaveBeenCalled();
    expect(view.getByTestId('compare-status').props.children).toMatch(/saved on this device/);

    fireEvent.press(view.getByTestId('compare-copy'));
    expect(view.getByTestId('compare-copy-status').props.children).toMatch(/copied as plain text/);
    const text = copied.mock.calls[0][0] as string;
    expect(text).toContain('Manual model comparison report');
    expect(text).toContain('Alpha 3B (alpha-3b-Q4_K_M.gguf)');
    expect(text).toContain('Beta 7B (beta-7b-Q4_0.gguf)');
    expect(text).toContain('FAIL: Expected one of: Canberra.');
    expect(text).not.toContain('/models/');
    copied.mockImplementationOnce(() => { throw new Error('clipboard busy'); });
    fireEvent.press(view.getByTestId('compare-copy'));
    expect(view.getByTestId('compare-copy-status').props.children).toMatch(/Could not copy the report/);

    view.unmount();
    const reopened = render(<ModelCompareScreen runner={makeRunner()} />);
    await waitFor(() => expect(reopened.getByTestId('compare-results')).toBeTruthy());
    expect(within(reopened.getByTestId('compare-model-0')).getByText('Alpha 3B')).toBeTruthy();
    expect(reopened.getByTestId('compare-saved-list')).toBeTruthy();
    expect(reopened.getAllByTestId(/^compare-report-/).length).toBeGreaterThan(0);
    copied.mockRestore();
  });

  it('shows loading or architecture failures as an error, keeps the good model results, and never fakes a score', async () => {
    const runner = makeRunner();
    const view = render(<ModelCompareScreen runner={runner} />);
    await pick(view, 'alpha', 'broken');
    fireEvent.press(view.getByTestId('compare-run'));
    await waitFor(() => expect(view.getByTestId('compare-results')).toBeTruthy());
    const broken = within(view.getByTestId('compare-model-1'));
    expect(broken.getByText('Not compatible on this device')).toBeTruthy();
    expect(broken.getByText(/architecture or file format is not supported/)).toBeTruthy();
    expect(view.getByTestId('compare-model-error-1').props.children).toMatch(/unknown model architecture/);
    expect(within(view.getByTestId('compare-result-1-factual-capital')).getByText('Not run for this model.')).toBeTruthy();
    expect(within(view.getByTestId('compare-model-0')).getByText('Compatible on this device')).toBeTruthy();
    expect(runner.generate).toHaveBeenCalledTimes(BUILTIN_FIXTURES.length);
  });

  it('does not run a model that fails the memory fit check', async () => {
    setModels([ALPHA, { ...BETA, id: 'big', name: 'Big 14B' }]);
    const runner = makeRunner();
    const view = render(<ModelCompareScreen runner={runner} />);
    await pick(view, 'alpha', 'big');
    fireEvent.press(view.getByTestId('compare-run'));
    await waitFor(() => expect(view.getByTestId('compare-results')).toBeTruthy());
    expect(runner.load).toHaveBeenCalledTimes(1);
    expect(within(view.getByTestId('compare-model-1')).getByText('Not compatible on this device')).toBeTruthy();
    expect(view.getByTestId('compare-model-error-1').props.children).toMatch(/does not fit in memory/);
  });

  it('adds a custom prompt with an expected phrase and checks it for both models', async () => {
    const runner = makeRunner({
      generate: jest.fn(async (model, fixture: CompareFixture) => {
        if (fixture.id.startsWith('custom-')) {
          return { text: model.id === 'alpha' ? 'I like banana bread.' : 'No fruit here.', wallMs: 200, completionTokens: 10 };
        }
        return { text: RIGHT[fixture.id] ?? 'ok', wallMs: 200, completionTokens: 10 };
      }),
    });
    const view = render(<ModelCompareScreen runner={runner} />);
    await pick(view, 'alpha', 'beta');
    fireEvent.changeText(view.getByTestId('compare-custom-title'), 'My fruit check');
    fireEvent.changeText(view.getByTestId('compare-custom-prompt'), 'Say a fruit');
    fireEvent.changeText(view.getByTestId('compare-custom-expected'), 'banana');
    fireEvent.press(view.getByTestId('compare-add-fixture'));
    expect(view.getByText('My fruit check')).toBeTruthy();
    expect(view.getAllByTestId(/^compare-remove-custom-/).length).toBe(1);
    fireEvent.press(view.getByTestId('compare-run'));
    await waitFor(() => expect(view.getByTestId('compare-results')).toBeTruthy());
    expect(view.getAllByText(/Found "banana"\./).length).toBe(1);
    expect(view.getByText(/Expected one of: banana\./)).toBeTruthy();
    expect(runner.generate).toHaveBeenCalledTimes((BUILTIN_FIXTURES.length + 1) * 2);
  });

  it('stops a run in progress, stops the engine and saves only partial results', async () => {
    let release: (() => void) | null = null;
    const runner = makeRunner({
      generate: jest.fn(async (model, fixture: CompareFixture) => {
        if (model.id === 'alpha' && fixture.id === 'factual-capital') {
          await new Promise<void>((resolve) => { release = resolve; });
        }
        return { text: 'Canberra', wallMs: 300, completionTokens: 10 };
      }),
      stop: jest.fn(async () => { release?.(); }),
    });
    const view = render(<ModelCompareScreen runner={runner} />);
    await pick(view, 'alpha', 'beta');
    fireEvent.press(view.getByTestId('compare-run'));
    await waitFor(() => expect(runner.generate).toHaveBeenCalledTimes(1));
    fireEvent.press(view.getByTestId('compare-cancel'));
    await waitFor(() => expect(view.getByTestId('compare-cancelled')).toBeTruthy());
    expect(runner.stop).toHaveBeenCalled();
    expect(runner.load).toHaveBeenCalledTimes(1);
    expect(runner.generate).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('compare-status').props.children).toMatch(/Partial report saved/);
    expect(within(view.getByTestId('compare-model-0')).getByText('Stopped before finishing')).toBeTruthy();
    expect(within(view.getByTestId('compare-result-1-factual-capital')).getByText('Not run for this model.')).toBeTruthy();
  });
});
