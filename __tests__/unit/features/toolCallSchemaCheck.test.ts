import { checkToolCallText, type ToolSchema } from '../../../src/services/toolCallSchemaCheck';

const schema: ToolSchema = {
  type: 'object',
  required: ['city', 'days'],
  additionalProperties: false,
  properties: {
    city: { type: 'string' },
    days: { type: 'integer' },
    units: { type: 'string', enum: ['c', 'f'] },
    tags: { type: 'array', items: { type: 'string' } },
  },
};

describe('tool call schema check', () => {
  it('accepts a call that matches', () => {
    expect(checkToolCallText('{"city":"Oslo","days":3,"units":"c","tags":["a"]}', schema)).toEqual({ ok: true });
  });
  it('reports a missing required field and a wrong type', () => {
    const r = checkToolCallText('{"city":4}', schema);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual(expect.arrayContaining(['$.city: expected string, got integer', '$.days: required']));
  });
  it('rejects unknown fields, bad enum values and bad array items', () => {
    const r = checkToolCallText('{"city":"x","days":1,"units":"k","extra":true,"tags":[1]}', schema);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('|')).toMatch(/units: not one of|extra: not allowed|tags\[0\]: expected string/);
  });
  it('rejects text that is not JSON', () => {
    expect(checkToolCallText('{city:', schema)).toEqual({ ok: false, errors: ['$: not valid JSON'] });
  });
});
