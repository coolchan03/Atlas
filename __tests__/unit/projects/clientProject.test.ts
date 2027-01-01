import {
  CLIENT_NAME_MAX,
  CLIENT_PROJECT_TEMPLATE,
  canAddClientProject,
  clientProjectDescription,
  clientProjectNotes,
  clientProjectPrefill,
  validateClientProject,
} from '../../../src/business/clientProject';

describe('client business projects', () => {
  it('uses a dedicated template name and offers client projects only on Business projects', () => {
    expect(CLIENT_PROJECT_TEMPLATE).toBe('business-client');
    expect(canAddClientProject({ kind: 'business' })).toBe(true);
    expect(canAddClientProject({ kind: 'general' })).toBe(false);
    expect(canAddClientProject({ kind: 'school' })).toBe(false);
    expect(canAddClientProject(null)).toBe(false);
  });

  it('describes a client folder and its parent business folder in plain words', () => {
    expect(clientProjectDescription('Northstar Books')).toBe(
      "Client project inside Northstar Books. Keeps one client's work in its own folder.",
    );
    expect(clientProjectDescription('')).toContain('your business folder');
  });

  it('writes starting notes that name the parent folder and the rules the assistant follows', () => {
    const notes = clientProjectNotes({ parentName: 'Northstar Books', businessName: 'Northstar Ltd' });
    expect(notes).toContain('Northstar Ltd');
    expect(notes).toContain('Northstar Books');
    expect(notes).toMatch(/Business Profile/i);
    expect(notes).toMatch(/source of truth/i);
    expect(notes).toMatch(/Do not fabricate/i);
    expect(notes).toMatch(/explicit approval/i);
    expect(notes).toMatch(/sharing rules/i);
    // Sensible fallbacks when no names are known yet.
    const plain = clientProjectNotes();
    expect(plain).toContain('your business folder');
    expect(plain).toContain('this business');
  });

  it('prefills only when the parent folder is a Business project', () => {
    expect(clientProjectPrefill({ id: 'b1', name: 'Northstar Books', kind: 'business' }, 'Northstar Ltd')).toEqual({
      description: expect.stringContaining('Northstar Books'),
      systemPrompt: expect.stringContaining('Northstar Ltd'),
    });
    expect(clientProjectPrefill({ id: 'g1', name: 'Notes', kind: 'general' })).toBeNull();
    expect(clientProjectPrefill(undefined)).toBeNull();
  });

  it('requires a client name and a real Business parent folder before saving', () => {
    const parent = { id: 'b1', name: 'Northstar Books', kind: 'business' };
    expect(validateClientProject({ name: '   ', parentId: 'b1', parent })).toMatchObject({
      ok: false,
      error: expect.stringContaining('client name'),
    });
    expect(validateClientProject({ name: 'x'.repeat(CLIENT_NAME_MAX + 1), parentId: 'b1', parent })).toMatchObject({
      ok: false,
      error: expect.stringContaining(String(CLIENT_NAME_MAX)),
    });
    expect(validateClientProject({ name: 'Acme', parentId: '', parent })).toMatchObject({
      ok: false,
      error: expect.stringContaining('business folder'),
    });
    expect(validateClientProject({ name: 'Acme', parentId: 'missing', parent: null })).toMatchObject({
      ok: false,
      error: expect.stringContaining('not found'),
    });
    expect(validateClientProject({ name: 'Acme', parentId: 'g1', parent: { id: 'g1', kind: 'general' } })).toMatchObject({
      ok: false,
      error: expect.stringContaining('Business project'),
    });
    expect(validateClientProject({ name: '  Acme Ltd  ', parentId: 'b1', parent })).toEqual({ ok: true, name: 'Acme Ltd' });
  });
});
