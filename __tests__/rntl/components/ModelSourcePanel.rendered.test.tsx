/**
 * MODEL-05 rendered checks: source facts, the four browser escape actions, gated links,
 * no-browser fallback, public-link copying and pending rows that survive until a validated import.
 */
import React from 'react';
import { Clipboard, Linking } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ModelSourcePanel } from '../../../src/components/models/ModelSourcePanel';
import { PendingBrowserImports } from '../../../src/components/models/PendingBrowserImports';
import { buildSourceInfo, pendingFromSource } from '../../../src/models/browserDownload';
import { usePendingBrowserImports } from '../../../src/models/pendingBrowserImports';

const mockImportSource = jest.fn();
let mockBusy: { fileName: string; fraction: number } | null = null;

jest.mock('../../../src/models/useBrowserImport', () => ({
  useBrowserImport: () => ({
    importSource: (request: unknown) => mockImportSource(request),
    busy: mockBusy,
    importing: !!mockBusy,
  }),
}));

const SECRET = 'hf_secret_token';
const source = buildSourceInfo({
  modelId: 'org/model', modelType: 'text', fileName: 'model-Q4_K_M.gguf', sizeBytes: 2048,
  revision: 'main', gated: false, sha256: 'a'.repeat(64),
  downloadUrl: `https://huggingface.co/org/model/resolve/main/model-Q4_K_M.gguf?token=${SECRET}`,
});
const gated = buildSourceInfo({
  modelId: 'org/gated-model', modelType: 'text', fileName: 'gated.gguf', sizeBytes: 4096,
  gated: 'manual',
  downloadUrl: 'https://huggingface.co/org/gated-model/resolve/main/gated.gguf',
});

describe('ModelSourcePanel', () => {
  let openSpy: jest.SpyInstance;
  let clipboardSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockBusy = null;
    usePendingBrowserImports.setState({ items: [] });
    openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    clipboardSpy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  });

  afterEach(() => {
    openSpy.mockRestore();
    clipboardSpy.mockRestore();
  });

  it('shows the file facts and opens the public download in the browser without the token', async () => {
    const view = render(<ModelSourcePanel source={source} testID="src" />);
    expect(view.getByTestId('src-fact-file')).toHaveTextContent(/model-Q4_K_M\.gguf/);
    expect(view.getByTestId('src-fact-publisher')).toHaveTextContent(/org/);
    expect(view.getByTestId('src-fact-host')).toHaveTextContent(/huggingface\.co/);
    expect(view.getByTestId('src-fact-revision')).toHaveTextContent(/main/);
    expect(view.getByTestId('src-fact-size')).toBeTruthy();
    expect(view.getByTestId('src-link')).toBeTruthy();

    fireEvent.press(view.getByTestId('src-open'));
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith(
      'https://huggingface.co/org/model/resolve/main/model-Q4_K_M.gguf',
    ));
    expect(JSON.stringify(openSpy.mock.calls)).not.toContain(SECRET);
    expect(await view.findByTestId('src-note')).toHaveTextContent(/Opened in the browser/);
  });

  it('opens the publisher page for a gated file and explains the sign-in step', async () => {
    const view = render(<ModelSourcePanel source={gated} testID="src" />);
    expect(view.getByTestId('src-gated')).toHaveTextContent(/Sign in on the publisher page/);
    fireEvent.press(view.getByTestId('src-open'));
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith('https://huggingface.co/org/gated-model'));
    expect(await view.findByTestId('src-note')).toHaveTextContent(/Sign in on the publisher page/);
  });

  it('copies only a public link and never the token', () => {
    const view = render(<ModelSourcePanel source={source} testID="src" />);
    fireEvent.press(view.getByTestId('src-copy'));
    expect(clipboardSpy).toHaveBeenCalledWith(
      'https://huggingface.co/org/model/resolve/main/model-Q4_K_M.gguf',
    );
    expect(String(clipboardSpy.mock.calls[0][0])).not.toContain(SECRET);
    expect(view.getByText('Copied')).toBeTruthy();
    expect(view.getByTestId('src-note')).toHaveTextContent('Public link copied.');
  });

  it('offers the copy hint when no browser can open', async () => {
    openSpy.mockRejectedValueOnce(new Error('no browser'));
    const view = render(<ModelSourcePanel source={source} testID="src" />);
    fireEvent.press(view.getByTestId('src-open'));
    expect(await view.findByTestId('src-note')).toHaveTextContent(/Copy the public link and open it yourself/);
  });

  it('shows the publisher model page action and the source link', async () => {
    const view = render(<ModelSourcePanel source={source} testID="src" />);
    fireEvent.press(view.getByTestId('src-page'));
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith('https://huggingface.co/org/model'));
    fireEvent.press(view.getByTestId('src-link'));
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith(
      'https://huggingface.co/org/model/blob/main/model-Q4_K_M.gguf',
    ));
  });

  it('imports a picked file and reports the validated result', async () => {
    mockImportSource.mockResolvedValueOnce({
      status: 'imported', fileName: 'model-Q4_K_M.gguf', message: 'model-Q4_K_M.gguf imported and checked (GGUF v3).',
    });
    const onImported = jest.fn();
    const view = render(<ModelSourcePanel source={source} testID="src" onImported={onImported} />);
    fireEvent.press(view.getByTestId('src-import'));
    await waitFor(() => expect(mockImportSource).toHaveBeenCalledWith(expect.objectContaining({ source })));
    expect(await view.findByTestId('src-note')).toHaveTextContent(/imported and checked/);
    expect(onImported).toHaveBeenCalledWith('model-Q4_K_M.gguf imported and checked (GGUF v3).');
  });

  it('shows why a rejected import failed and stays usable', async () => {
    mockImportSource.mockResolvedValueOnce({
      status: 'invalid', message: 'model-Q4_K_M.gguf is a web page, not a model file. Sign in on the publisher page, then download the file itself.',
    });
    const view = render(<ModelSourcePanel source={source} testID="src" />);
    fireEvent.press(view.getByTestId('src-import'));
    expect(await view.findByTestId('src-note')).toHaveTextContent(/web page, not a model file/);
    expect(view.getByTestId('src-import').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('disables the actions and shows progress while an import is running', () => {
    mockBusy = { fileName: 'model-Q4_K_M.gguf', fraction: 0.4 };
    const view = render(<ModelSourcePanel source={source} testID="src" />);
    expect(view.getByTestId('src-import').props.accessibilityState).toMatchObject({ disabled: true });
    expect(view.getByTestId('src-open').props.accessibilityState).toMatchObject({ disabled: true });
    expect(view.getByTestId('src-progress')).toHaveTextContent(/Checking and importing model-Q4_K_M\.gguf 40%/);
  });

  it('keeps a wait row after a browser launch until a validated import removes it', async () => {
    usePendingBrowserImports.setState({ items: [pendingFromSource(source, 1)] });
    mockImportSource.mockResolvedValueOnce({
      status: 'imported', fileName: 'model-Q4_K_M.gguf', message: 'model-Q4_K_M.gguf imported and checked.',
    });
    const onImported = jest.fn();
    const view = render(<PendingBrowserImports onImported={onImported} />);
    expect(view.getByText('Waiting for browser download')).toBeTruthy();
    expect(view.getByText(/not confirmed yet/)).toBeTruthy();
    fireEvent.press(view.getByTestId(`pending-source-${source.key}-import`));
    await waitFor(() => expect(onImported).toHaveBeenCalled());
    expect(usePendingBrowserImports.getState().items).toEqual([]);
  });

  it('lets the person remove a wait row without importing', () => {
    usePendingBrowserImports.setState({ items: [pendingFromSource(source, 1)] });
    const view = render(<PendingBrowserImports />);
    fireEvent.press(view.getByTestId(`pending-browser-import-remove-${source.key}`));
    expect(usePendingBrowserImports.getState().items).toEqual([]);
  });
});
