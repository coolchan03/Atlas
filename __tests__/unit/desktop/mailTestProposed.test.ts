/**
 * Windows email Test connection: proposed form settings (and an optional new password) are tested before saving.
 * A failed test never replaces the working saved account; with no proposed settings the saved account is tested.
 */
const mail = require('../../../desktop/lib/mail.cjs');
const extras = require('../../../desktop/lib/extras.cjs');

function registerHost() {
  const store: Record<string, string> = {};
  const handlers: Record<string, (e?: unknown, req?: unknown) => Promise<unknown>> = {};
  const secrets = {
    get: (key: string) => store[key] ?? null,
    set: (key: string, value: string) => { store[key] = value; },
    remove: (key: string) => { delete store[key]; },
  };
  const ipcMain = { handle: (channel: string, fn: (e?: unknown, req?: unknown) => Promise<unknown>) => { handlers[channel] = fn; } };
  extras.register({
    ipcMain,
    electron: { desktopCapturer: {}, screen: {}, shell: {} },
    diskfs: { real: (p: string) => p },
    userData: '/tmp/atlas-mail-proposed-test',
    send: () => undefined,
    secrets: { ...secrets, __testNoAutoInstall: true },
  });
  const call = async (name: string, req?: unknown) => {
    const out = await handlers[`ext:${name}`](null, req);
    if (out && typeof out === 'object' && '__err' in out) throw new Error((out as { __err: { message: string } }).__err.message);
    return out;
  };
  return { call, store };
}

const OLD_ACCOUNT = {
  address: 'old@example.com', name: 'Old', imapHost: 'imap.old.example', imapPort: 993, imapSecure: true,
  smtpHost: 'smtp.old.example', smtpPort: 465, smtpSecure: true,
};
const PROPOSED = {
  address: 'new@example.com', name: 'New', imapHost: 'imap.new.example', imapPort: 993, imapSecure: true,
  smtpHost: 'smtp.new.example', smtpPort: 587, smtpSecure: false, password: 'new-secret',
};

describe('Windows mail:test handler', () => {
  afterEach(() => { jest.restoreAllMocks(); });

  it('tests proposed settings without saving, and a failed test leaves the working account unchanged', async () => {
    const check = jest.spyOn(mail, 'imapCheck');
    const { call, store } = registerHost();
    await call('mail:save', { ...OLD_ACCOUNT, password: 'saved-secret' });
    const before = { ...store };

    check.mockRejectedValueOnce(new Error('IMAP login failed.'));
    await expect(call('mail:test', PROPOSED)).rejects.toThrow('IMAP login failed.');
    expect(check).toHaveBeenCalledWith({ config: expect.objectContaining({
      address: 'new@example.com', imapHost: 'imap.new.example', smtpPort: 587, smtpSecure: false,
    }), password: 'new-secret' });
    expect(store).toEqual(before);
    expect(await call('mail:status')).toMatchObject({ configured: true, account: { address: 'old@example.com' } });

    // With no proposed settings, the unchanged saved account is tested.
    check.mockResolvedValueOnce({ ok: true, messages: 4, unseen: 2 });
    await expect(call('mail:test')).resolves.toEqual({ ok: true, messages: 4, unseen: 2 });
    expect(check).toHaveBeenLastCalledWith({ config: expect.objectContaining({ address: 'old@example.com', imapHost: 'imap.old.example' }), password: 'saved-secret' });
  });

  it('uses the saved password for proposed settings without a new password, and rejects a bad proposal before connecting', async () => {
    const check = jest.spyOn(mail, 'imapCheck').mockResolvedValue({ ok: true, messages: 1, unseen: 0 });
    const { call } = registerHost();
    await call('mail:save', { ...OLD_ACCOUNT, password: 'saved-secret' });
    const { password: _omitted, ...withoutPassword } = PROPOSED;

    await expect(call('mail:test', withoutPassword)).resolves.toMatchObject({ ok: true });
    expect(check).toHaveBeenCalledWith({ config: expect.objectContaining({ address: 'new@example.com' }), password: 'saved-secret' });

    check.mockClear();
    await expect(call('mail:test', { ...PROPOSED, address: 'not-an-address' })).rejects.toThrow(/email address/);
    expect(check).not.toHaveBeenCalled();
  });

  it('asks for an app password when proposed settings have none and no account is saved', async () => {
    const check = jest.spyOn(mail, 'imapCheck');
    const { call } = registerHost();
    const { password: _omitted, ...withoutPassword } = PROPOSED;
    await expect(call('mail:test', withoutPassword)).rejects.toThrow(/app password/);
    expect(check).not.toHaveBeenCalled();
  });
});

export {};
