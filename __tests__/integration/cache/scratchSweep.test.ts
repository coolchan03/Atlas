/**
 * Startup sweep: scratch files from finished jobs go once they are older than the limit. Newer scratch, and cache folders that are
 * not scratch, stay. The file listing comes from the device's file system (the native boundary), with the ages set here.
 */
import RNFS from 'react-native-fs';
import { installNativeBoundary } from '../../harness/nativeBoundary';
import { sweepOldScratch, SCRATCH_MAX_AGE_MS } from '../../../src/services/cacheCleanup';

describe('sweepOldScratch', () => {
  beforeEach(() => { installNativeBoundary({ fs: true }); });
  afterEach(() => { jest.restoreAllMocks(); });

  it('removes old scratch files and leaves new scratch and other cache folders alone', async () => {
    const now = Date.parse('2026-12-07T12:00:00Z');
    const old = new Date(now - SCRATCH_MAX_AGE_MS - 60_000);
    const fresh = new Date(now - 60_000);
    jest.spyOn(RNFS, 'readDir').mockResolvedValue([
      { name: 'office_old.docx', path: '/caches/office_old.docx', isDirectory: () => false, isFile: () => true, size: 500, mtime: old } as never,
      { name: 'office_new.docx', path: '/caches/office_new.docx', isDirectory: () => false, isFile: () => true, size: 700, mtime: fresh } as never,
      { name: 'podcast-audio', path: '/caches/podcast-audio', isDirectory: () => false, isFile: () => true, size: 900, mtime: old } as never,
    ]);
    const unlink = jest.spyOn(RNFS, 'unlink').mockResolvedValue(undefined);

    const freed = await sweepOldScratch(now);

    expect(unlink.mock.calls.map((c) => c[0])).toEqual(['/caches/office_old.docx']);
    expect(freed).toBe(500);
  });
});
