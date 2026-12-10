import { executeToolCall } from '../../../src/services/tools/handlers';

describe('work tools via the tool dispatcher', () => {
  it('read_receipt returns vendor, date and total from receipt text and lists what is missing', async () => {
    const full = await executeToolCall({
      name: 'read_receipt',
      arguments: { text: 'Corner Cafe\n12/03/2026\nLatte 4.50\nTax 0.40\nTotal 4.90' },
    });
    expect(full.error).toBeUndefined();
    expect(full.content).toContain('Vendor: Corner Cafe');
    expect(full.content).toContain('Date: 2026-12-03');
    expect(full.content).toContain('Total: 4.90');
    expect(full.content).toContain('Tax: 0.40');

    const partial = await executeToolCall({ name: 'read_receipt', arguments: { text: 'Latte 4.50' } });
    expect(partial.content).toContain('Total: not found');
    expect(partial.content).toContain('Missing:');
  });
});
