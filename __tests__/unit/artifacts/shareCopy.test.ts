import { isShareCancellation, shareCopy } from '../../../src/artifacts/editors/shareCopy';

describe('shareCopy', () => {
  it('reports success when the share sheet completes', async () => {
    const share = jest.fn(async () => ({ action: 'sharedAction' }));
    await expect(shareCopy('Plan', 'copy', share)).resolves.toEqual({ ok: true });
    expect(share).toHaveBeenCalledWith({ title: 'Plan', message: 'copy' });
  });

  it('treats a dismissed share sheet as a cancel, not a failure', async () => {
    await expect(shareCopy('Plan', 'copy', async () => ({ action: 'dismissedAction' }))).resolves.toEqual({ ok: false, cancelled: true });
    await expect(shareCopy('Plan', 'copy', async () => { throw new Error('User did not share'); })).resolves.toEqual({ ok: false, cancelled: true });
  });

  it('returns the real error when the share sheet fails', async () => {
    await expect(shareCopy('Plan', 'copy', async () => { throw new Error('Share service unavailable'); })).resolves.toEqual({ ok: false, error: 'Share service unavailable' });
    await expect(shareCopy('Plan', 'copy', async () => { throw new Error(''); })).resolves.toEqual({ ok: false, error: 'The share sheet could not open.' });
  });

  it('spots cancellation codes as well as cancelled messages', () => {
    expect(isShareCancellation({ code: 'E_SHARE_CANCELED' })).toBe(true);
    expect(isShareCancellation({ message: 'Share dismissed by user' })).toBe(true);
    expect(isShareCancellation(new Error('Permission denied'))).toBe(false);
    expect(isShareCancellation(null)).toBe(false);
  });
});
