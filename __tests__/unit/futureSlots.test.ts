import fs from 'fs';
import path from 'path';
import { FUTURE_SLOTS } from '../../src/future';

describe('future slots', () => {
  it('each slot has a unique id and a plan file', () => {
    const ids = FUTURE_SLOTS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const slot of FUTURE_SLOTS) {
      expect(fs.existsSync(path.join(__dirname, '../..', slot.plan))).toBe(true);
    }
  });
});
