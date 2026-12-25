import {
  receiptForResult, recordToolReceipt, resetToolReceipt, toolReceiptThisTurn,
} from '../../../src/services/generationToolLoop';

beforeEach(() => resetToolReceipt());

describe('tool receipt', () => {
  it('summarises an ok result and trims long output to 160 characters', () => {
    const long = `Found 3 pages.\n${'word '.repeat(200)}`;
    const entry = receiptForResult('web_search', { status: 'ok', content: long });
    expect(entry.name).toBe('web_search');
    expect(entry.status).toBe('ok');
    expect(entry.summary.length).toBeLessThanOrEqual(160);
    expect(entry.summary.endsWith('…')).toBe(true);
    expect(entry.summary).not.toMatch(/\n/);
    expect(receiptForResult('read_file', { status: 'ok', content: '  short   text  ' }).summary).toBe('short text');
    expect(receiptForResult('calculator', { status: 'ok', content: '' }).summary).toBe('Done.');
  });

  it('marks errors and empty results in plain words', () => {
    expect(receiptForResult('run_shell', { status: 'error', error: 'Command timed out after 10 minutes.', content: '' })).toEqual({
      name: 'run_shell', status: 'error', summary: 'Command timed out after 10 minutes.',
    });
    expect(receiptForResult('web_search', { status: 'empty', content: '' }).summary).toBe('Nothing came back.');
    expect(receiptForResult('web_search', { content: 'Some result' } as never).status).toBe('ok');
    expect(receiptForResult('web_search', { error: 'No network', content: '' } as never).status).toBe('error');
    expect(receiptForResult('web_search', { content: '' } as never).status).toBe('empty');
  });

  it('keeps calls in order and stops at 20 entries', () => {
    for (let i = 0; i < 25; i++) recordToolReceipt(`tool_${i}`, { status: 'ok', content: `result ${i}` });
    const receipt = toolReceiptThisTurn();
    expect(receipt).toHaveLength(20);
    expect(receipt[0]).toEqual({ name: 'tool_0', status: 'ok', summary: 'result 0' });
    expect(receipt[19].name).toBe('tool_19');
  });

  it('starts empty again after a reset', () => {
    recordToolReceipt('web_search', { status: 'ok', content: 'x' });
    resetToolReceipt();
    expect(toolReceiptThisTurn()).toEqual([]);
  });
});
