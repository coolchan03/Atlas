import { branchFor, commitStep, commitTitle, githubRepoOf, openStepsPullRequest, parseRun, psQuote, useGitSteps } from '../../../src/coding/gitSteps';

/** A pretend repo: answers git commands the way run_shell replies, and records what ran. */
function fakeGit(over: Record<string, string> = {}) {
  const ran: string[] = [];
  let branch = 'main';
  const run = jest.fn(async (command: string) => {
    ran.push(command);
    for (const [start, reply] of Object.entries(over)) if (command.startsWith(start)) return reply;
    if (command === 'git rev-parse --is-inside-work-tree') return 'Exit code 0.\ntrue';
    if (command === 'git branch --show-current') return `Exit code 0.\n${branch}`;
    if (command.startsWith('git rev-parse --verify')) return 'Exit code 1.\n(no output)';
    if (command.startsWith('git switch -c ')) { branch = command.slice('git switch -c '.length).replace(/'/g, ''); return 'Exit code 0.\n(no output)'; }
    if (command.startsWith('git add')) return 'Exit code 0.\n(no output)';
    if (command.startsWith('git commit')) return 'Exit code 0.\n[x 1a2b3c4] done';
    if (command === 'git rev-parse --short HEAD') return 'Exit code 0.\n1a2b3c4';
    if (command === 'git rev-parse --abbrev-ref origin/HEAD') return 'Exit code 0.\norigin/main';
    if (command.startsWith('git log')) return 'Exit code 0.\n1a2b3c4 Add the login form';
    if (command.startsWith('git diff --stat')) return 'Exit code 0.\n src/login.ts | 40 +++\n 1 file changed';
    if (command.startsWith('git push')) return 'Exit code 0.\n(no output)';
    if (command === 'git remote get-url origin') return 'Exit code 0.\nhttps://github.com/jordan/atlas.git';
    return 'Exit code 1.\nunknown';
  });
  return { run, ran };
}

beforeEach(() => useGitSteps.setState({ enabled: true, folders: {}, branches: {} }));

describe('git steps helpers', () => {
  it('names a branch from the task, quotes for PowerShell, and reads replies', () => {
    expect(branchFor('Add a login form, with "remember me"!')).toBe('atlas/add-a-login-form-with-remember');
    expect(branchFor('???', 1000)).toMatch(/^atlas\/task-/);
    expect(psQuote("it's")).toBe("'it''s'");
    expect(commitTitle('\n  Fix the  crash on start\nmore')).toBe('Fix the crash on start');
    expect(commitTitle('x'.repeat(100)).length).toBeLessThanOrEqual(72);
    expect(parseRun('Exit code 0.\n(no output)')).toEqual({ ok: true, out: '', ran: true });
    expect(parseRun('The command did not run.').ran).toBe(false);
    expect(githubRepoOf('git@github.com:jordan/atlas.git')).toEqual({ owner: 'jordan', repo: 'atlas' });
    expect(githubRepoOf('https://gitlab.com/a/b.git')).toBeNull();
  });
});

describe('a commit per step on a branch per chat', () => {
  it('asks once per folder, makes the branch, and commits only the files it wrote', async () => {
    const { run, ran } = fakeGit();
    const confirm = jest.fn(async () => true);
    const line = await commitStep({ chatId: 'c1', folder: 'C:\\code\\app', task: 'Add the login form', paths: ['src/login.ts', 'src/login.ts'], run, confirm });
    expect(line).toBe('Committed "Add the login form" (1a2b3c4) on the branch atlas/add-the-login-form.');
    expect(ran).toContain("git switch -c 'atlas/add-the-login-form'");
    expect(ran).toContain("git commit -m 'Add the login form' -- 'src/login.ts'");
    expect(confirm).toHaveBeenCalledTimes(1);
    await commitStep({ chatId: 'c1', folder: 'C:\\code\\app', task: 'Then style it', paths: ['src/login.css'], run, confirm });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(useGitSteps.getState().branches.c1).toBe('atlas/add-the-login-form');
  });
  it('gives a new chat its own branch when one with the same name is already there', async () => {
    const { run, ran } = fakeGit({ "git rev-parse --verify --quiet 'refs/heads/atlas/add-the-login-form'": 'Exit code 0.\nabc123' });
    const line = await commitStep({ chatId: 'c2', folder: 'C:\\code\\app', task: 'Add the login form', paths: ['src/login.ts'], run, confirm: async () => true });
    expect(line).toContain('on the branch atlas/add-the-login-form-2.');
    expect(ran).toContain("git switch -c 'atlas/add-the-login-form-2'");
    expect(useGitSteps.getState().branches.c2).toBe('atlas/add-the-login-form-2');
  });
  it('does nothing when the person says no, outside a repo, or when turned off', async () => {
    const no = fakeGit();
    expect(await commitStep({ chatId: 'c', folder: 'F', task: 't', paths: ['a.ts'], run: no.run, confirm: async () => false })).toBe('');
    expect(no.ran.some((c) => c.startsWith('git commit'))).toBe(false);
    expect(useGitSteps.getState().folders.F).toBe('no');
    const outside = fakeGit({ 'git rev-parse --is-inside-work-tree': 'Exit code 128.\nfatal: not a git repository' });
    expect(await commitStep({ chatId: 'c', folder: 'G', task: 't', paths: ['a.ts'], run: outside.run, confirm: async () => true })).toBe('');
    useGitSteps.getState().setEnabled(false);
    const off = fakeGit();
    expect(await commitStep({ chatId: 'c', folder: 'H', task: 't', paths: ['a.ts'], run: off.run, confirm: async () => true })).toBe('');
    expect(off.ran).toEqual([]);
  });
  it('says so when the branch cannot be switched to', async () => {
    const { run } = fakeGit({ 'git switch': 'Exit code 1.\nerror: your local changes would be overwritten' });
    const line = await commitStep({ chatId: 'c2', folder: 'F2', task: 'Fix it', paths: ['a.ts'], run, confirm: async () => true });
    expect(line).toMatch(/^Could not switch to the branch atlas\/fix-it: error: your local changes/);
  });
});

describe('a pull request the person approves', () => {
  it('pushes and opens only after a yes, and never merges', async () => {
    useGitSteps.setState({ branches: { c1: 'atlas/login' } });
    const { run, ran } = fakeGit();
    const open = jest.fn(async () => 'https://github.com/jordan/atlas/pull/7');
    const confirm = jest.fn(async (..._args: string[]) => true);
    const reply = await openStepsPullRequest({ chatId: 'c1', folder: 'F', title: 'Login form', body: 'Adds it', run, confirm, open });
    expect(confirm.mock.calls[0][1]).toMatch(/Add the login form/);
    expect(ran).toContain("git push -u origin 'atlas/login'");
    expect(open).toHaveBeenCalledWith({ owner: 'jordan', repo: 'atlas' }, { head: 'atlas/login', base: 'main', title: 'Login form', body: 'Adds it' });
    expect(reply).toMatch(/pull\/7[\s\S]*will not merge/);
    expect(ran.some((c) => /merge/.test(c))).toBe(false);
  });
  it('pushes nothing on a no, and gives a link when there is no token', async () => {
    useGitSteps.setState({ branches: { c1: 'atlas/login' } });
    const no = fakeGit();
    expect(await openStepsPullRequest({ chatId: 'c1', folder: 'F', title: 't', body: '', run: no.run, confirm: async () => false, open: async () => null })).toMatch(/nothing was pushed/);
    expect(no.ran.some((c) => c.startsWith('git push'))).toBe(false);
    const link = fakeGit();
    expect(await openStepsPullRequest({ chatId: 'c1', folder: 'F', title: 't', body: '', run: link.run, confirm: async () => true, open: async () => null }))
      .toMatch(/github\.com\/jordan\/atlas\/compare\/main\.\.\.atlas\/login\?expand=1/);
  });
  it('needs a branch first', async () => {
    const { run } = fakeGit();
    expect(await openStepsPullRequest({ chatId: 'none', folder: 'F', title: 't', body: '', run, confirm: async () => true, open: async () => null })).toMatch(/no git steps branch/);
  });
});
