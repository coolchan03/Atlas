import { Clipboard, Share } from 'react-native';
import * as DT from '../../../src/atlasTools/deviceTools';
import { runPersonTool } from '../../../src/services/tools/personTools';

describe('spreadsheet, clipboard and share sheet', () => {
  it('reads a csv into rows', async () => {
    jest.spyOn(DT, 'readSpreadsheetText').mockResolvedValue('item,qty\n"Bolt, steel",4\nnut,9\n');
    const out = await runPersonTool({ name: 'read_spreadsheet', arguments: { path: 'stock.csv' } });
    expect(out).toBe('3 rows.\nitem | qty\nBolt, steel | 4\nnut | 9');
  });

  it('caps the rows it shows and says how many were left out', async () => {
    jest.spyOn(DT, 'readSpreadsheetText').mockResolvedValue('a,b\n1,2\n3,4\n');
    const out = await runPersonTool({ name: 'read_spreadsheet', arguments: { path: 'stock.csv', max_rows: '1' } });
    expect(out).toBe('3 rows.\na | b\n(Showing 1 of 3 rows.)');
    await expect(runPersonTool({ name: 'read_spreadsheet', arguments: {} })).rejects.toThrow(/path/);
  });

  it('copies text to the clipboard and reports it', async () => {
    const set = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
    const out = await runPersonTool({ name: 'clipboard_copy', arguments: { text: 'Trip list' } });
    expect(set).toHaveBeenCalledWith('Trip list');
    expect(out).toMatch(/Copied to the clipboard/);
    set.mockRestore();
  });

  it('copies table rows as a table with plain TSV fallback', async () => {
    const set = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
    const out = await runPersonTool({ name: 'clipboard_copy', arguments: { text: 'Item\tQty\nBolt\t4', format: 'table' } });
    expect(set).toHaveBeenCalledWith('Item\tQty\nBolt\t4');
    expect(out).toMatch(/Copied 2 table rows/);
    await expect(runPersonTool({ name: 'clipboard_copy', arguments: { text: '   ', format: 'table' } })).rejects.toThrow(/Missing required parameter/);
    set.mockRestore();
  });

  it('opens the share sheet for a share request', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as any);
    const out = await runPersonTool({ name: 'share_text', arguments: { text: 'Trip list', title: 'Atlas' } });
    expect(share).toHaveBeenCalledWith({ message: 'Trip list', title: 'Atlas' });
    expect(out).toMatch(/Opened the share sheet/);
    share.mockRestore();
  });
});
