import { redactSecrets, allowedSecretsFor, REDACTED } from '../../../src/secrets/redaction';

describe('secrets are masked and only reach the tools that were given them', () => {
  it('masks a known value and a key-shaped string, and leaves short words alone', () => {
    const out = redactSecrets('use hunter2hunter2 and ghp_abcdefghijklmnopqrstuvwx, key stays', ['hunter2hunter2', 'key']);
    expect(out).toBe(`use ${REDACTED} and ${REDACTED}, key stays`);
  });

  it('a tool gets only its listed secrets, and an unknown tool gets none', () => {
    const map = { github_write: ['github_token'] };
    expect(allowedSecretsFor('github_write', ['github_token', 'search_key'], map)).toEqual({
      allowed: ['github_token'],
      denied: ['search_key'],
    });
    expect(allowedSecretsFor('run_code', ['github_token'], map).allowed).toEqual([]);
  });
});
