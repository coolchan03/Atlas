/**
 * The loader's time limit grows with the model: a flat 120 s cut off healthy first loads of big models (the file is read cold from
 * storage after the app is reopened), and a load cut off that way blocks every other load until it is released.
 */
import { textLoadTimeoutMs } from '../../../src/services/activeModelService/types';

const GB = 1024 ** 3;

describe('textLoadTimeoutMs', () => {
  it('keeps the old 120 s for a tiny or unknown-size model', () => {
    expect(textLoadTimeoutMs({})).toBe(120_000);
    expect(textLoadTimeoutMs({ fileSize: 0 })).toBe(120_000);
  });

  it('adds a minute per gigabyte, picture file included', () => {
    expect(textLoadTimeoutMs({ fileSize: 4 * GB })).toBe(360_000);
    expect(textLoadTimeoutMs({ fileSize: 4 * GB, mmProjFileSize: GB })).toBe(420_000);
  });

  it('never waits more than 15 minutes', () => {
    expect(textLoadTimeoutMs({ fileSize: 40 * GB })).toBe(900_000);
  });
});
