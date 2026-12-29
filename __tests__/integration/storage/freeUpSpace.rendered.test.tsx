/**
 * Free up space rendered through the Storage section: safe caches are ticked, other items need an explicit tick,
 * in-use and personal items stay out, the confirmation names what stops working, only ticked items are removed,
 * lists refresh after removal, and failures stay in the list with a readable message.
 */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockScanCaches = jest.fn();
const mockClearCaches = jest.fn();
const mockLoadStorageGroups = jest.fn();

jest.mock('../../../src/services/cacheCleanup', () => ({
  scanCaches: (...args: any[]) => mockScanCaches(...args),
  clearCaches: (...args: any[]) => mockClearCaches(...args),
}));
jest.mock('../../../src/storage/storageGroups', () => ({
  loadStorageGroups: (...args: any[]) => mockLoadStorageGroups(...args),
}));

const MB = 1024 * 1024;

function setup(alertImpl?: (title: string, message: string, buttons?: any[]) => void) {
  installNativeBoundary({});
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const spy = jest.spyOn(Alert, 'alert').mockImplementation((title: any, message: any, buttons: any) => {
    if (alertImpl) alertImpl(title, message, buttons);
  });
  const { FreeUpSpaceSection } = require('../../../src/screens/storage/FreeUpSpaceSection');
  return { rtl, React, spy, FreeUpSpaceSection };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Free up space section', () => {
  it('ticks safe caches only, leaves in-use and personal items out, and frees just the ticked items', async () => {
    let caches: any[] = [
      { id: 'podcast-audio', label: 'Briefing audio', path: '/c/podcast-audio', bytes: 3 * MB, rebuild: 'Made again when you play it.', safeByDefault: true },
      { id: 'office_1', label: 'Leftover files', path: '/c/office_1', bytes: 1 * MB, rebuild: 'Not needed again.', safeByDefault: false, note: 'A job is running and may be using this.' },
    ];
    const modelRemove = jest.fn(async () => undefined);
    let groups: any[] = [
      { id: 'models', title: 'Language models', items: [
        { id: 'm2', name: 'Spare model', bytes: 2 * 1024 * MB, category: 'redownloadable', warning: 'It has to be downloaded again to use it.', remove: modelRemove },
        { id: 'm1', name: 'Active model', bytes: 4 * 1024 * MB, category: 'redownloadable', inUse: true, warning: 'It has to be downloaded again to use it.', remove: modelRemove },
      ] },
      { id: 'recordings', title: 'Recordings', items: [
        { id: 'rec1', name: 'Meeting', bytes: 5 * MB, category: 'personal', warning: 'The audio and its transcript are deleted.', remove: jest.fn() },
      ] },
    ];
    mockScanCaches.mockImplementation(async () => caches);
    mockLoadStorageGroups.mockImplementation(async () => groups);
    mockClearCaches.mockImplementation(async (items: any[]) => {
      const ids = new Set(items.map((i) => i.id));
      const freed = items.reduce((sum, i) => sum + i.bytes, 0);
      caches = caches.filter((i) => !ids.has(i.id));
      return freed;
    });

    const { rtl, React, spy, FreeUpSpaceSection } = setup();
    const onChanged = jest.fn(async () => ({ availableBytes: 50 * 1024 * MB }));
    const view = rtl.render(React.createElement(FreeUpSpaceSection, { onChanged }));

    await rtl.waitFor(() => expect(view.getByTestId('free-up-space-summary')).toBeTruthy());
    expect(view.getByTestId('free-up-space-summary').props.children).toMatch(/3 MB of temporary files/);

    // Safe cache is ticked; unsafe cache, spare model and spare image-like rows are not.
    expect(view.getByTestId('free-up-cache:podcast-audio').props.accessibilityState).toMatchObject({ checked: true });
    expect(view.getByTestId('free-up-cache:office_1').props.accessibilityState).toMatchObject({ checked: false });
    expect(view.getByTestId('free-up-storage:models:m2').props.accessibilityState).toMatchObject({ checked: false });

    // In-use models are left out with a note; personal items are not offered.
    expect(view.queryByTestId('free-up-storage:models:m1')).toBeNull();
    expect(view.getByTestId('free-up-space-blocked')).toHaveTextContent(/Active model/);
    expect(view.queryByTestId('free-up-storage:recordings:rec1')).toBeNull();
    expect(view.getByTestId('free-up-space-personal')).toHaveTextContent(/personal files/);

    // Sorted largest first: spare model, briefing audio, leftover files.
    const rows = view.UNSAFE_getAllByType(require('react-native').TouchableOpacity)
      .map((node: any) => node.props.testID)
      .filter((id: string | undefined) => typeof id === 'string' && id.startsWith('free-up-') && id !== 'free-up-space-run');
    expect(rows).toEqual(['free-up-storage:models:m2', 'free-up-cache:podcast-audio', 'free-up-cache:office_1']);

    rtl.fireEvent.press(view.getByTestId('free-up-space-run'));
    expect(spy).toHaveBeenCalledWith('Free 3 MB?', expect.stringContaining('Briefing audio (3 MB): Made again when you play it.'), expect.any(Array));
    expect(spy.mock.calls[0][1]).toContain('This cannot be undone.');

    const confirmButtons = spy.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
    await rtl.act(async () => { confirmButtons.find((b) => b.text === 'Free space')!.onPress!(); await new Promise((r) => setTimeout(r, 0)); });

    expect(mockClearCaches).toHaveBeenCalledWith([expect.objectContaining({ id: 'podcast-audio' })]);
    expect(modelRemove).not.toHaveBeenCalled();
    await rtl.waitFor(() => expect(view.getByTestId('free-up-space-message')).toBeTruthy());
    expect(view.getByTestId('free-up-space-message').props.children).toMatch(/Freed 3 MB\./);
    expect(view.getByTestId('free-up-space-message').props.children).toMatch(/Free space on this device: 50\.0 GB\./);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(view.queryByTestId('free-up-cache:podcast-audio')).toBeNull();
    expect(view.getByTestId('free-up-cache:office_1')).toBeTruthy();
  });

  it('asks before removing an explicitly ticked model, names what stops working, and reports failures', async () => {
    const caches = [
      { id: 'podcast-audio', label: 'Briefing audio', path: '/c/podcast-audio', bytes: 3 * MB, rebuild: 'Made again when you play it.', safeByDefault: true },
    ];
    let cacheState = caches;
    const modelRemove = jest.fn(async () => { throw new Error('Cannot remove: file is open'); });
    const groups = [
      { id: 'models', title: 'Language models', items: [
        { id: 'm2', name: 'Spare model', bytes: 2 * 1024 * MB, category: 'redownloadable', warning: 'It has to be downloaded again to use it.', remove: modelRemove },
      ] },
    ];
    mockScanCaches.mockImplementation(async () => cacheState);
    mockLoadStorageGroups.mockImplementation(async () => groups);
    // clearCaches removes the cache, but the model keeps failing and stays in the list.
    mockClearCaches.mockImplementation(async (items: any[]) => {
      const ids = new Set(items.map((i) => i.id));
      cacheState = cacheState.filter((i) => !ids.has(i.id));
      return items.reduce((sum, i) => sum + i.bytes, 0);
    });

    const { rtl, React, spy, FreeUpSpaceSection } = setup();
    const view = rtl.render(React.createElement(FreeUpSpaceSection, { onChanged: async () => undefined }));
    await rtl.waitFor(() => expect(view.getByTestId('free-up-storage:models:m2')).toBeTruthy());

    rtl.fireEvent.press(view.getByTestId('free-up-storage:models:m2'));
    expect(view.getByTestId('free-up-storage:models:m2').props.accessibilityState).toMatchObject({ checked: true });
    rtl.fireEvent.press(view.getByTestId('free-up-space-run'));

    const confirmTitle = spy.mock.calls[0][0];
    const confirmMessage = spy.mock.calls[0][1];
    expect(confirmTitle).toMatch(/Free 2\.0 GB\?/);
    expect(confirmMessage).toContain('Spare model (2.0 GB): It has to be downloaded again to use it.');
    expect(confirmMessage).toContain('Briefing audio (3 MB): Made again when you play it.');

    const confirmButtons = spy.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
    await rtl.act(async () => { confirmButtons.find((b) => b.text === 'Free space')!.onPress!(); await new Promise((r) => setTimeout(r, 0)); });

    expect(modelRemove).toHaveBeenCalledTimes(1);
    await rtl.waitFor(() => expect(view.getByTestId('free-up-space-message')).toBeTruthy());
    const message = view.getByTestId('free-up-space-message').props.children;
    expect(message).toMatch(/Freed 3 MB\./);
    expect(message).toMatch(/Could not remove: Spare model\./);
    // The failed item stays in the list.
    expect(view.getByTestId('free-up-storage:models:m2')).toBeTruthy();
    // A visible failure alert names the item and the reason (no silent failure).
    const failureCall = spy.mock.calls.find((call) => call[0] === 'Some items were not removed');
    expect(failureCall).toBeTruthy();
    expect(failureCall![1]).toContain('Spare model: Cannot remove: file is open');
  });
});
