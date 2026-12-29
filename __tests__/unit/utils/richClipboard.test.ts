import { Clipboard, NativeModules, Platform } from 'react-native';
import { copyTableToClipboard, readClipboardTable } from '../../../src/utils/richClipboard';

const originalOS = Platform.OS;
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const originalClipboardItem = Object.getOwnPropertyDescriptor(globalThis, 'ClipboardItem');
const originalBlob = Object.getOwnPropertyDescriptor(globalThis, 'Blob');

afterEach(() => {
  Platform.OS = originalOS;
  delete (NativeModules as { AtlasDevice?: unknown }).AtlasDevice;
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else delete (globalThis as { navigator?: unknown }).navigator;
  if (originalClipboardItem) Object.defineProperty(globalThis, 'ClipboardItem', originalClipboardItem);
  else delete (globalThis as { ClipboardItem?: unknown }).ClipboardItem;
  if (originalBlob) Object.defineProperty(globalThis, 'Blob', originalBlob);
  else delete (globalThis as { Blob?: unknown }).Blob;
  jest.restoreAllMocks();
});

describe('rich table clipboard', () => {
  it('falls back to plain text and reports it when there is no rich clipboard', async () => {
    const set = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
    await expect(copyTableToClipboard([['A', 'B'], ['1', '2']])).resolves.toBe('plain');
    expect(set).toHaveBeenCalledWith('A\tB\n1\t2');
    await expect(copyTableToClipboard([['A', 'B'], ['1', '2']], 'csv')).resolves.toBe('plain');
    expect(set).toHaveBeenLastCalledWith('A,B\r\n1,2');
  });

  it('uses the Android native HTML clipboard when it is present', async () => {
    Platform.OS = 'android';
    const setClipboardHtml = jest.fn().mockResolvedValue(true);
    (NativeModules as { AtlasDevice?: unknown }).AtlasDevice = { setClipboardHtml };
    const set = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
    await expect(copyTableToClipboard([['A', 'B'], ['1', '2']])).resolves.toBe('rich');
    expect(setClipboardHtml).toHaveBeenCalledWith(expect.stringContaining('<table'), 'A\tB\n1\t2');
    expect(set).not.toHaveBeenCalled();
  });

  it('writes HTML and plain text with the browser clipboard API, and reads HTML tables back', async () => {
    class FakeBlob {
      constructor(public parts: string[], public options: { type: string }) {}
      async text() { return this.parts.join(''); }
    }
    class FakeClipboardItem {
      constructor(public items: Record<string, FakeBlob>) {}
    }
    Object.defineProperty(globalThis, 'Blob', { value: FakeBlob, configurable: true });
    Object.defineProperty(globalThis, 'ClipboardItem', { value: FakeClipboardItem, configurable: true });
    const written: FakeClipboardItem[] = [];
    const html = '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>';
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          write: async (items: FakeClipboardItem[]) => { written.push(...items); },
          read: async () => [{
            types: ['text/html', 'text/plain'],
            getType: async (type: string) => new FakeBlob([type === 'text/html' ? html : 'A\tB\n1\t2'], { type }),
          }],
        },
      },
    });
    await expect(copyTableToClipboard([['A', 'B'], ['1', '2']])).resolves.toBe('rich');
    expect(written).toHaveLength(1);
    expect(written[0].items['text/html'].parts[0]).toContain('<table');
    expect(written[0].items['text/plain'].parts[0]).toBe('A\tB\n1\t2');
    await expect(readClipboardTable()).resolves.toEqual([['A', 'B'], ['1', '2']]);
  });

  it('reads plain text from the React Native clipboard as a table', async () => {
    jest.spyOn(Clipboard, 'getString').mockResolvedValue('A\tB\n1\t2');
    await expect(readClipboardTable()).resolves.toEqual([['A', 'B'], ['1', '2']]);
  });
});
