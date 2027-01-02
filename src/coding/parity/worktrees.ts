/** Worktree manager: every change uses argv git calls; create/remove need explicit approval and truthful dry-runs. */
import type { CommandResult } from './types';
import type { AdminPolicy } from '../../admin/types';
import { evaluatePolicy } from '../../admin/policy';
import { boundText, formatArgv, safeMessage } from './util';

export type WorktreeKind = 'feat' | 'fix' | 'chore' | 'docs' | 'test' | 'refactor';
const KINDS: readonly WorktreeKind[] = ['feat', 'fix', 'chore', 'docs', 'test', 'refactor'];

export interface GitRunner {
  run(args: string[], options?: { cwd?: string }): Promise<CommandResult>;
}

export interface WorktreeOptions {
  baseDir?: string;
  branchPrefix?: string;
  policy?: AdminPolicy;
}

export interface WorktreePlan {
  branch: string;
  path: string;
  command: string[];
}

export interface WorktreeInfo {
  path: string;
  head: string;
  branch?: string;
  detached: boolean;
  bare: boolean;
  isMain: boolean;
}

export interface CreateWorktreeInput {
  title: string;
  kind?: WorktreeKind;
  suffix?: string;
  baseRef?: string;
  approved?: boolean;
  dryRun?: boolean;
}

export interface WorktreeChangeOptions {
  approved?: boolean;
  force?: boolean;
}

export interface RemoveWorktreeResult {
  removed: boolean;
  requiresApproval?: boolean;
  path: string;
  reason?: string;
}

export function safeWorktreeSlug(value: string, max = 40): string {
  const slug = value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/g, '');
  if (!slug) throw new Error('The task needs a title with letters or numbers.');
  return slug;
}

function validateBaseDir(baseDir: string): string {
  const clean = baseDir.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const parts = clean.split('/');
  if (!clean || parts.some((part) => !part || part === '.' || part === '..') || /^[A-Za-z]:/.test(clean)) {
    throw new Error('The worktree base folder must be a safe relative path.');
  }
  return clean;
}

function validateRef(ref: string): string {
  const value = ref.trim();
  if (!value || value.length > 200 || value.startsWith('-') || /[\s~^:?*[\]\\]|\.\.|@\{/.test(value)) {
    throw new Error('The base ref is not a safe Git branch or tag name.');
  }
  return value;
}

function gitFailure(action: string, result: CommandResult): Error {
  const detail = (result.stderr || result.stdout || '').trim();
  return new Error(detail ? `${action}: ${safeMessage(detail, 'Git failed.')}` : `${action} failed with exit code ${result.code}.`);
}

export class WorktreeManager {
  private readonly runner: GitRunner;
  private readonly configuredRoot: string;
  private readonly baseDir: string;
  private readonly branchPrefix: string;
  private readonly policy?: AdminPolicy;
  private topLevel = '';

  constructor(runner: GitRunner, repoRoot: string, options: WorktreeOptions = {}) {
    if (!repoRoot.trim() || repoRoot.includes('\0')) throw new Error('A workspace folder is needed.');
    this.runner = runner;
    this.configuredRoot = repoRoot.replace(/[\\/]+$/g, '');
    this.baseDir = validateBaseDir(options.baseDir ?? '.atlas/worktrees');
    this.branchPrefix = validateBaseDir(options.branchPrefix ?? 'atlas');
    this.policy = options.policy;
  }

  private enforcePolicy(action: string, approved = false): void {
    if (!this.policy) return;
    const decision = evaluatePolicy(this.policy, { kind: 'tool', id: `coding-worktree:${action}`, approved });
    if (!decision.allowed) throw new Error(decision.reason);
  }

  get root(): string {
    return this.topLevel || this.configuredRoot;
  }

  async validateRepo(): Promise<string> {
    const result = await this.runner.run(['rev-parse', '--show-toplevel'], { cwd: this.configuredRoot });
    if (result.code !== 0) throw new Error('This folder is not a Git repository.');
    const top = result.stdout.trim().split(/\r?\n/)[0];
    if (!top) throw new Error('Git did not return the repository folder.');
    this.topLevel = top.replace(/[\\/]+$/g, '');
    return this.topLevel;
  }

  plan(title: string, kind: WorktreeKind = 'feat', suffix = ''): WorktreePlan {
    if (!this.topLevel) throw new Error('Validate the Git repository before planning worktrees.');
    if (!KINDS.includes(kind)) throw new Error('Unknown worktree kind.');
    const slug = safeWorktreeSlug(title);
    const cleanSuffix = suffix ? safeWorktreeSlug(suffix, 16) : '';
    const leaf = cleanSuffix ? `${slug}-${cleanSuffix}` : slug;
    const branch = `${this.branchPrefix}/${kind}/${leaf}`;
    const path = `${this.root}/${this.baseDir}/${leaf}`;
    return { branch, path, command: ['git', 'worktree', 'add', '-b', branch, path] };
  }

  /** Creates a worktree only when approved; dryRun returns the plan and runs no command. */
  async create(input: CreateWorktreeInput): Promise<{ created: boolean; requiresApproval?: boolean; dryRun: boolean; plan: WorktreePlan }> {
    const kind = input.kind ?? 'feat';
    this.enforcePolicy('create', input.approved === true);
    await this.validateRepo();
    const plan = this.plan(input.title, kind, input.suffix ?? '');
    if (!input.approved) return { created: false, requiresApproval: true, dryRun: true, plan };
    if (input.dryRun) return { created: false, dryRun: true, plan };
    const baseRef = input.baseRef === undefined ? undefined : validateRef(input.baseRef);
    const exists = await this.runner.run(['show-ref', '--verify', '--quiet', `refs/heads/${plan.branch}`], { cwd: this.root });
    if (exists.code === 0) throw new Error(`A branch named ${plan.branch} already exists.`);
    const args = [...plan.command.slice(1), ...(baseRef ? [baseRef] : [])];
    const result = await this.runner.run(args, { cwd: this.root });
    if (result.code !== 0) throw gitFailure('Could not create the worktree', result);
    return { created: true, dryRun: false, plan };
  }

  async list(): Promise<WorktreeInfo[]> {
    await this.validateRepo();
    const result = await this.runner.run(['worktree', 'list', '--porcelain'], { cwd: this.root });
    if (result.code !== 0) throw gitFailure('Could not list worktrees', result);
    return parsePorcelain(result.stdout, this.root);
  }

  async status(path: string): Promise<{ clean: boolean; changes: string[] }> {
    await this.validateRepo();
    this.assertInsideRoot(path);
    const result = await this.runner.run(['-C', path, 'status', '--porcelain'], { cwd: this.root });
    if (result.code !== 0) throw gitFailure('Could not check worktree status', result);
    const changes = result.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    return { clean: changes.length === 0, changes: changes.slice(0, 200) };
  }

  /** Dry-run and approval are both required before a worktree is removed. */
  async remove(path: string, options: WorktreeChangeOptions = {}): Promise<RemoveWorktreeResult> {
    this.enforcePolicy('remove', options.approved === true);
    if (!options.approved) return { removed: false, requiresApproval: true, path };
    await this.validateRepo();
    this.assertInsideRoot(path);
    if (this.samePath(path, this.root)) throw new Error('Refusing to remove the main workspace.');
    const list = await this.list();
    const entry = list.find((item) => this.samePath(item.path, path) && !item.isMain);
    if (!entry) throw new Error('That folder is not a known worktree.');
    if (!this.isAtlasOwned(entry)) throw new Error('Refusing to remove a worktree that Atlas did not create.');
    const state = await this.status(entry.path);
    if (!state.clean) return { removed: false, path: entry.path, reason: 'The worktree has uncommitted changes. Commit or discard them before removing it.' };
    const result = await this.runner.run(['worktree', 'remove', entry.path], { cwd: this.root });
    if (result.code !== 0) throw gitFailure('Could not remove the worktree', result);
    return { removed: true, path: entry.path };
  }

  /** Resets one Atlas-managed worktree after a failed attempt so a retry starts from a clean tree. */
  async resetWorktree(path: string): Promise<void> {
    this.enforcePolicy('reset', true);
    await this.validateRepo();
    this.assertInsideRoot(path);
    const list = await this.list();
    const entry = list.find((item) => this.samePath(item.path, path) && !item.isMain);
    if (!entry) throw new Error('That folder is not a known worktree.');
    if (!this.isAtlasOwned(entry)) throw new Error('Refusing to reset a worktree that Atlas did not create.');
    const reset = await this.runner.run(['-C', entry.path, 'reset', '--hard', 'HEAD'], { cwd: this.root });
    if (reset.code !== 0) throw gitFailure('Could not reset the worktree', reset);
    const clean = await this.runner.run(['-C', entry.path, 'clean', '-fd'], { cwd: this.root });
    if (clean.code !== 0) throw gitFailure('Could not clean the worktree', clean);
  }

  /** Removes clean Atlas-managed worktrees only; user-created and dirty worktrees are skipped. */
  async cleanup(options: WorktreeChangeOptions = {}): Promise<{ removed: string[]; skipped: Array<{ path: string; reason: string }>; requiresApproval?: boolean }> {
    this.enforcePolicy('cleanup', options.approved === true);
    if (!options.approved) return { removed: [], skipped: [], requiresApproval: true };
    const list = await this.list();
    const removed: string[] = [];
    const skipped: Array<{ path: string; reason: string }> = [];
    for (const item of list.filter((entry) => !entry.isMain)) {
      if (!this.isAtlasOwned(item)) {
        skipped.push({ path: item.path, reason: 'Not an Atlas-managed worktree.' });
        continue;
      }
      const result = await this.remove(item.path, options);
      if (result.removed) removed.push(item.path);
      else skipped.push({ path: item.path, reason: result.reason ?? 'Not removed.' });
    }
    return { removed, skipped };
  }

  previewCreate(input: Omit<CreateWorktreeInput, 'approved' | 'dryRun'>): string {
    const plan = this.plan(input.title, input.kind ?? 'feat', input.suffix ?? '');
    return formatArgv(plan.command[0], [...plan.command.slice(1), ...(input.baseRef ? [validateRef(input.baseRef)] : [])]);
  }

  private assertInsideRoot(path: string): void {
    const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '');
    const root = this.root.replace(/\\/g, '/').replace(/\/+$/, '');
    const same = this.samePath(normalized, root);
    if (!same && !normalized.startsWith(`${root}/`)) throw new Error('The worktree path is outside this repository.');
    if (normalized.split('/').some((part) => part === '..')) throw new Error('The worktree path is not safe.');
  }

  private isAtlasOwned(entry: WorktreeInfo): boolean {
    if (entry.isMain || entry.bare) return false;
    const root = this.root.replace(/\\/g, '/').replace(/\/+$/, '');
    const base = `${root}/${this.baseDir}/`;
    const path = entry.path.replace(/\\/g, '/').replace(/\/+$/, '');
    if (!path.startsWith(base)) return false;
    const relative = path.slice(base.length);
    if (!relative || relative.split('/').some((part) => !part || part === '.' || part === '..')) return false;
    return (entry.branch ?? '').startsWith(`${this.branchPrefix}/`);
  }

  private samePath(a: string, b: string): boolean {
    return a.replace(/\\/g, '/').replace(/\/+$/, '') === b.replace(/\\/g, '/').replace(/\/+$/, '');
  }
}

export function parsePorcelain(output: string, mainRoot: string): WorktreeInfo[] {
  const main = mainRoot.replace(/\\/g, '/').replace(/\/+$/, '');
  const records: WorktreeInfo[] = [];
  for (const block of output.split(/\r?\n\r?\n/)) {
    const fields = block.split(/\r?\n/).filter(Boolean);
    if (!fields.length) continue;
    const info: Partial<WorktreeInfo> & { head: string; path: string } = { path: '', head: '' };
    for (const field of fields) {
      const index = field.indexOf(' ');
      const key = index === -1 ? field : field.slice(0, index);
      const value = index === -1 ? '' : field.slice(index + 1).trim();
      if (key === 'worktree') info.path = value;
      else if (key === 'HEAD') info.head = value;
      else if (key === 'branch') info.branch = value.replace(/^refs\/heads\//, '');
      else if (key === 'detached') info.detached = true;
      else if (key === 'bare') info.bare = true;
    }
    if (!info.path) continue;
    records.push({
      path: info.path, head: info.head || 'unknown', branch: info.branch,
      detached: !!info.detached, bare: !!info.bare,
      isMain: info.path.replace(/\\/g, '/').replace(/\/+$/, '') === main,
    });
  }
  return records;
}

/** Bounded one-line summary for panels. */
export function worktreeSummary(info: WorktreeInfo): string {
  const label = info.branch ? info.branch : info.detached ? 'detached' : 'unknown branch';
  return boundText(`${label} — ${info.path}`, 180).text;
}
