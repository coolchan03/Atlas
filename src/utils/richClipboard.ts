/**
 * Clipboard copy and paste for tables. Copy writes an HTML table plus plain TSV/CSV, so word processors and notes keep
 * the table structure and spreadsheets get cells. Android uses the native HTML clipboard; web and Windows use the
 * browser clipboard API; other hosts fall back to plain text.
 */
import { Clipboard, NativeModules, Platform } from 'react-native';
import { parseClipboardTable, tableToCsv, tableToHtml, tableToTsv, type TableRows } from './tableFormat';

type ClipboardItemLike = new (items: Record<string, Blob>) => unknown;
type NavigatorClipboard = {
  write?: (items: unknown[]) => Promise<void>;
  read?: () => Promise<Array<{ types: string[]; getType: (type: string) => Promise<Blob> }>>;
  readText?: () => Promise<string>;
};
type AtlasDeviceClipboard = { setClipboardHtml?: (html: string, plain: string) => Promise<boolean> };
type BlobLike = new (parts: string[], options: { type: string }) => Blob;

const navigatorClipboard = (): NavigatorClipboard | undefined => {
  const nav = (globalThis as unknown as { navigator?: { clipboard?: NavigatorClipboard } }).navigator;
  return nav?.clipboard;
};

/** Copies rows as a rich HTML table and plain text ('tsv' by default, or 'csv'). Returns 'rich' when HTML was written. */
export async function copyTableToClipboard(rows: TableRows, plain: 'tsv' | 'csv' = 'tsv'): Promise<'rich' | 'plain'> {
  if (!rows.length) return 'plain';
  const html = tableToHtml(rows);
  const plainText = plain === 'csv' ? tableToCsv(rows) : tableToTsv(rows);

  const device = (NativeModules as { AtlasDevice?: AtlasDeviceClipboard }).AtlasDevice;
  if (Platform.OS === 'android' && typeof device?.setClipboardHtml === 'function') {
    try {
      const ok = await device.setClipboardHtml(html, plainText);
      if (ok !== false) return 'rich';
    } catch { /* Fall back to the browser clipboard or plain text. */ }
  }

  const clipboard = navigatorClipboard();
  const ClipboardItemCtor = (globalThis as { ClipboardItem?: ClipboardItemLike }).ClipboardItem;
  const BlobCtor = (globalThis as { Blob?: BlobLike }).Blob;
  if (clipboard?.write && ClipboardItemCtor && BlobCtor) {
    try {
      const item = new ClipboardItemCtor({
        'text/html': new BlobCtor([html], { type: 'text/html' }),
        'text/plain': new BlobCtor([plainText], { type: 'text/plain' }),
      });
      await clipboard.write([item]);
      return 'rich';
    } catch { /* Fall back to plain text. */ }
  }

  Clipboard.setString(plainText);
  return 'plain';
}

/** Reads clipboard text and HTML (when the host allows it) and returns table rows. Returns [] when empty. */
export async function readClipboardTable(): Promise<TableRows> {
  let text = '';
  let html: string | undefined;

  const clipboard = navigatorClipboard();
  if (clipboard?.read) {
    try {
      const items = await clipboard.read();
      for (const item of items) {
        if (!html && item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
        if (!text && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
      }
    } catch { /* Reading HTML needs permission on some browsers. */ }
  }
  if (!text && clipboard?.readText) {
    try { text = await clipboard.readText(); } catch { /* Fall back to the React Native clipboard. */ }
  }
  if (!text && !html) {
    try { text = await Clipboard.getString(); } catch { return []; }
  }
  return parseClipboardTable(text, html);
}
