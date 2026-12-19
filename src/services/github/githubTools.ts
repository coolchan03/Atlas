/**
 * The github_* tools the model calls. Policy comes first: only the repos the person listed, only atlas/ branches,
 * never the default branch, merges only for pull requests Atlas opened. Every change to GitHub asks the person first.
 * The REST calls themselves are in githubApi.ts.
 */
import { withActivity } from '../agentActivity';
import { askChoice } from '../confirmChoice';
import { useGitHubRepos } from './githubRepos';
import { loadGitHubToken } from './githubToken';
import * as api from './githubApi';
import {
  branchWriteProblem, isAllowedRepo, isAtlasBranch, isAtlasPullRequest, newBranchName, parseRepo, pathProblem, touchesWorkflow,
} from './githubPolicy';
import { checkGithubWrite, MAX_UPLOAD_BYTES, utf8Bytes } from './standingRules';

/** The most text of a file returned to the model in one read. */
const MAX_READ_CHARS = 8_000;
/** The most text Atlas will commit in one write. */
const MAX_WRITE_CHARS = 50_000;
const MAX_LIST_ITEMS = 20;
/** The most files one pull or publish may move at once. */
const MAX_PULL_FILES = 30;
const MAX_PUBLISH_FILES = 30;

/** The connection for a repo the person listed, or an error the model is told about. */
async function connect(repoArg: unknown): Promise<api.Conn> {
  const token = await loadGitHubToken();
  if (!token) throw new Error('GitHub is not connected. Ask the person to add a token in Settings > GitHub.');
  const full = String(repoArg ?? '');
  if (!isAllowedRepo(useGitHubRepos.getState().repos, full)) {
    throw new Error(`Atlantis can use only the repos the person listed in Settings > GitHub. ${full || 'That repo'} is not on the list.`);
  }
  const parsed = parseRepo(full);
  if (!parsed) throw new Error('Write the repo as owner/name.');
  return { token, owner: parsed.owner, repo: parsed.repo };
}

/** What the model is told when the person says no. Starts the way the activity log recognises a decline. */
const DECLINED = 'The person did not allow it. Nothing was changed on GitHub. Do not try again unless they ask you to.';

/** Asks the person before a change. "Deny" and dismissing both count as no. */
async function allowed(title: string, message: string): Promise<boolean> {
  return (await askChoice(title, message, { allowAlways: false })) !== 'deny';
}

const text = (args: Record<string, unknown>, key: string): string => String(args[key] ?? '').trim();

function listText(entries: api.DirEntry[]): string {
  if (entries.length === 0) return 'This folder is empty.';
  const shown = entries.slice(0, MAX_LIST_ITEMS).map((e) => (e.type === 'dir' ? `${e.name}/` : `${e.name} (${e.size} bytes)`));
  const more = entries.length > MAX_LIST_ITEMS ? `\n(${entries.length - MAX_LIST_ITEMS} more not listed)` : '';
  return shown.join('\n') + more;
}

async function readText(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const path = text(args, 'path');
  const problem = pathProblem(path);
  if (problem) throw new Error(problem);
  const file = await api.readFile(c, path, text(args, 'ref') || undefined);
  const body = file.text.length > MAX_READ_CHARS ? `${file.text.slice(0, MAX_READ_CHARS)}\n... (cut short; the file is ${file.size} bytes)` : file.text;
  return `${path} (sha ${file.sha}):\n${body}`;
}

/** Checks a file's size and length the same way for every upload and direct write. */
function checkTextSize(path: string, body: string): number {
  if (body.length > MAX_WRITE_CHARS) throw new Error(`The file ${path} is too long (over ${MAX_WRITE_CHARS} characters). Split the change.`);
  const bytes = utf8Bytes(body);
  if (!checkGithubWrite({ kind: 'create', bytes }).ok) throw new Error(`The file ${path} is too large to write (over ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB).`);
  return bytes;
}

/** The chat that is open, so a file path in a coding chat is read from its work folder. */
function activeConversationId(): string | undefined {
  try {
    const { useChatStore } = require('../../stores/chatStore') as typeof import('../../stores/chatStore');
    return useChatStore.getState().activeConversationId ?? undefined;
  } catch { return undefined; }
}

/** Reads a local text file from the Atlas workspace (or the coding work folder on Windows). */
async function readLocalFile(localPath: string): Promise<string> {
  const DT = require('../../atlasTools/deviceTools') as typeof import('../../atlasTools/deviceTools');
  const { pathForChat } = require('../../coding/workFolder') as typeof import('../../coding/workFolder');
  const target = await pathForChat(localPath, activeConversationId());
  const body = await DT.readWholeText(target);
  if (body === null) throw new Error(`File not found in the workspace: ${localPath}`);
  return body;
}

/** Confirms, then commits one file's text to an atlas/ branch. Shared by direct writes and uploads. */
async function commitFile(c: api.Conn, input: { path: string; body: string; message: string; branch?: string; title: string; about: string }): Promise<string> {
  const problem = pathProblem(input.path);
  if (problem) throw new Error(problem);
  const bytes = checkTextSize(input.path, input.body);
  const message = input.message || 'Update from Atlantis';
  const info = await api.getRepo(c);
  const branch = input.branch || newBranchName(message);
  const branchProblem = branchWriteProblem(branch, info.default_branch);
  if (branchProblem) throw new Error(branchProblem);
  const workflowNote = touchesWorkflow(input.path) ? ' This changes a GitHub workflow file, which can run code on GitHub.' : '';
  const yes = await allowed(
    input.title,
    `${input.about} in ${c.owner}/${c.repo}, on branch ${branch} (made if it is new). The default branch ${info.default_branch} is not touched.${workflowNote}`,
  );
  if (!yes) return DECLINED;
  await api.ensureBranch(c, branch, info.default_branch);
  const sha = await api.fileShaOnBranch(c, input.path, branch);
  // The person's yes above is the confirmation for an overwrite; the shared rule enforces it at the write.
  const verdict = checkGithubWrite(sha ? { kind: 'overwrite', bytes, confirmed: yes } : { kind: 'create', bytes });
  if (!verdict.ok) throw new Error('Atlantis needs your confirmation before it overwrites a file.');
  const url = await api.putFile(c, { path: input.path, text: input.body, message, branch, sha });
  return `Committed ${input.path} on branch ${branch}: ${url}`;
}

async function writeFile(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const path = text(args, 'path');
  const body = String(args.text ?? '');
  const done = await commitFile(c, {
    path, body, message: text(args, 'message'), branch: text(args, 'branch') || undefined,
    title: 'Change a file on GitHub?', about: `Write ${body.length} characters to ${path}`,
  });
  return done === DECLINED ? done : `${done}. Open a pull request with github_open_pr only when the person asks.`;
}

/** Saves a repo file into the Atlas workspace, after a yes. Replacing a local copy is covered by the same yes. */
async function downloadFile(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const path = text(args, 'path');
  const problem = pathProblem(path);
  if (problem) throw new Error(problem);
  const ref = text(args, 'ref') || undefined;
  const file = await api.readFile(c, path, ref);
  checkTextSize(path, file.text);
  const saveTo = text(args, 'saveTo') || `GitHub/${c.owner}/${c.repo}/${path}`;
  const DT = require('../../atlasTools/deviceTools') as typeof import('../../atlasTools/deviceTools');
  await DT.resolvePath(saveTo); // refuse a bad or private path before asking
  const yes = await allowed(
    'Download a file from GitHub?',
    `Save ${path} from ${c.owner}/${c.repo}${ref ? ` (${ref})` : ''} to ${saveTo} in the Atlas workspace (${file.size} bytes). An existing local file with that name is replaced.`,
  );
  if (!yes) return DECLINED;
  await DT.writeApprovedFile(saveTo, file.text);
  return `Downloaded ${path} to ${saveTo} (${file.size} bytes).`;
}

/** Pulls the latest copies of one or more repo files from a branch into the workspace GitHub folder, after one yes. */
async function pullFiles(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const raw = text(args, 'paths') || text(args, 'path');
  const paths = [...new Set(raw.split(/[\n,]/).map((p) => p.trim()).filter(Boolean))];
  if (!paths.length) throw new Error('Give one or more file paths in the repo, one per line.');
  if (paths.length > MAX_PULL_FILES) throw new Error(`Pull ${MAX_PULL_FILES} files at most in one step.`);
  for (const p of paths) { const problem = pathProblem(p); if (problem) throw new Error(`${p}: ${problem}`); }
  const ref = text(args, 'ref') || undefined;
  const files: Array<{ path: string; text: string }> = [];
  let total = 0;
  for (const p of paths) {
    const file = await api.readFile(c, p, ref);
    checkTextSize(p, file.text);
    total += utf8Bytes(file.text);
    if (total > MAX_UPLOAD_BYTES) throw new Error(`The files are too large to pull in one step (over ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB). Pull fewer files.`);
    files.push({ path: p, text: file.text });
  }
  const folder = `GitHub/${c.owner}/${c.repo}`;
  const yes = await allowed(
    'Pull files from GitHub?',
    `Pull the latest ${files.length} file${files.length === 1 ? '' : 's'} from ${c.owner}/${c.repo}${ref ? ` on ${ref}` : ''} into ${folder} in the Atlas workspace. Local copies with the same names are replaced.`,
  );
  if (!yes) return DECLINED;
  const DT = require('../../atlasTools/deviceTools') as typeof import('../../atlasTools/deviceTools');
  const saved: string[] = [];
  for (const f of files) {
    await DT.writeApprovedFile(`${folder}/${f.path}`, f.text);
    saved.push(`${folder}/${f.path}`);
  }
  return `Pulled ${saved.length} file${saved.length === 1 ? '' : 's'} from ${c.owner}/${c.repo}${ref ? ` on ${ref}` : ''} to:\n${saved.map((p) => `- ${p}`).join('\n')}`;
}

/** Uploads a local workspace file to the repo on an atlas/ branch, after a yes. */
async function uploadFile(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const localPath = text(args, 'localPath');
  if (!localPath) throw new Error('Give the localPath of the file to upload (a path in the Atlas workspace or the work folder).');
  const body = await readLocalFile(localPath);
  const path = text(args, 'path') || localPath.replace(/\\/g, '/').replace(/^\.\//, '');
  const done = await commitFile(c, {
    path, body, message: text(args, 'message') || `Upload ${path}`, branch: text(args, 'branch') || undefined,
    title: 'Upload a file to GitHub?', about: `Upload ${localPath} (${utf8Bytes(body)} bytes) to ${path}`,
  });
  return done === DECLINED ? done : `${done}. Open a pull request with github_open_pr or github_publish only when the person asks.`;
}

/** The files a publish will send: local paths listed in `paths` and repo-to-local (or text:) pairs in `files`. */
async function publishEntries(args: Record<string, unknown>): Promise<Array<{ repoPath: string; body: string }>> {
  const entries: Array<{ repoPath: string; body: string }> = [];
  const rawPaths = text(args, 'paths');
  for (const localPath of rawPaths.split(/\r?\n/).map((p) => p.trim()).filter(Boolean)) {
    entries.push({ repoPath: localPath.replace(/\\/g, '/').replace(/^\.\//, ''), body: await readLocalFile(localPath) });
  }
  const map = args.files && typeof args.files === 'object' && !Array.isArray(args.files) ? args.files as Record<string, unknown> : {};
  for (const [repoPath, value] of Object.entries(map)) {
    const v = String(value ?? '');
    entries.push({ repoPath, body: v.startsWith('text:') ? v.slice(5) : await readLocalFile(v) });
  }
  if (!entries.length) throw new Error('Give the files to publish: local file paths under paths, or repo paths mapped to local paths (or text:...) under files.');
  if (entries.length > MAX_PUBLISH_FILES) throw new Error(`Publish ${MAX_PUBLISH_FILES} files at most in one step.`);
  for (const e of entries) { const problem = pathProblem(e.repoPath); if (problem) throw new Error(`${e.repoPath}: ${problem}`); checkTextSize(e.repoPath, e.body); }
  return entries;
}

/** Uploads local files to an atlas/ branch and opens a pull request in one approved step. */
async function publishFiles(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const title = text(args, 'title');
  if (!title) throw new Error('Give the pull request a title.');
  const entries = await publishEntries(args);
  const message = text(args, 'message') || title;
  const info = await api.getRepo(c);
  const branch = text(args, 'branch') || newBranchName(title);
  const branchProblem = branchWriteProblem(branch, info.default_branch);
  if (branchProblem) throw new Error(branchProblem);
  const workflowNote = entries.some((e) => touchesWorkflow(e.repoPath)) ? ' It changes a GitHub workflow file, which can run code on GitHub.' : '';
  const yes = await allowed(
    'Publish files to GitHub?',
    `Commit ${entries.length} file${entries.length === 1 ? '' : 's'} to ${c.owner}/${c.repo} on branch ${branch} (made if it is new) and open a pull request "${title}" into ${info.default_branch}. The default branch is not touched.${workflowNote}`,
  );
  if (!yes) return DECLINED;
  await api.ensureBranch(c, branch, info.default_branch);
  for (const e of entries) {
    const sha = await api.fileShaOnBranch(c, e.repoPath, branch);
    const bytes = utf8Bytes(e.body);
    const verdict = checkGithubWrite(sha ? { kind: 'overwrite', bytes, confirmed: yes } : { kind: 'create', bytes });
    if (!verdict.ok) throw new Error('Atlantis needs your confirmation before it overwrites a file.');
    await api.putFile(c, { path: e.repoPath, text: e.body, message, branch, sha });
  }
  const pr = await api.openPullRequest(c, { head: branch, base: info.default_branch, title, body: text(args, 'body') || 'Published by Atlantis.' });
  return `Published ${entries.length} file${entries.length === 1 ? '' : 's'} to branch ${branch} and opened pull request #${pr.number}: ${pr.html_url}. Merge it with github_merge_pr only when the person asks.`;
}

async function openPr(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const branch = text(args, 'branch');
  if (!isAtlasBranch(branch)) throw new Error('Atlantis opens pull requests only from its own atlas/ branches.');
  const title = text(args, 'title') || branch;
  const info = await api.getRepo(c);
  if (!(await allowed('Open a pull request?', `Open "${title}" on GitHub, from ${branch} into ${info.default_branch} in ${c.owner}/${c.repo}.`))) return DECLINED;
  const pr = await api.openPullRequest(c, { head: branch, base: info.default_branch, title, body: text(args, 'body') || 'Opened by Atlantis.' });
  return `Opened pull request #${pr.number}: ${pr.html_url}. Merge it with github_merge_pr only when the person asks.`;
}

async function mergePr(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const number = Number(args.number);
  if (!Number.isInteger(number) || number < 1) throw new Error('Give the pull request number.');
  const pr = await api.getPullRequest(c, number);
  if (!isAtlasPullRequest(pr, `${c.owner}/${c.repo}`)) throw new Error(`Atlantis merges only pull requests it opened from its own atlas/ branches in this repo. #${number} comes from ${pr.head.ref}.`);
  if (!(await allowed('Merge this pull request?', `Merge #${number} "${pr.title}" into ${pr.base?.ref ?? 'the default branch'} in ${c.owner}/${c.repo}.`))) return DECLINED;
  const result = await api.mergePullRequest(c, number);
  return result.merged ? `Merged #${number}.` : `GitHub did not merge #${number}: ${result.message}`;
}

async function runWorkflow(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const workflow = text(args, 'workflow');
  const ref = text(args, 'ref');
  if (!workflow || !ref) throw new Error('Give the workflow file or id, and the branch to run it on.');
  const raw = args.inputs;
  const inputs = Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).map(([k, v]) => [k, String(v)]));
  if (!(await allowed('Start a GitHub workflow?', `Start ${workflow} on ${ref} in ${c.owner}/${c.repo}. It runs on GitHub, and what it does depends on the workflow.`))) return DECLINED;
  await api.runWorkflow(c, { workflow, ref, inputs });
  return `Started ${workflow} on ${ref}. Check it with github_runs.`;
}

/** One line for the activity log, one formatter per tool. File contents are never logged. */
const SUMMARY_FORMS: Record<string, (args: Record<string, unknown>) => string> = {
  github_repos: () => 'listed repos',
  github_create_repo: (a) => `created a private repo ${String(a.name ?? '?')}`,
  github_write: (a) => `wrote ${String(a.path ?? '?')} in ${String(a.repo ?? '?')}`,
  github_upload: (a) => `uploaded ${String(a.path ?? a.localPath ?? '?')} to ${String(a.repo ?? '?')}`,
  github_download: (a) => `downloaded ${String(a.path ?? '?')} from ${String(a.repo ?? '?')}`,
  github_pull: (a) => `pulled files from ${String(a.repo ?? '?')}`,
  github_publish: (a) => `published files to ${String(a.repo ?? '?')}`,
  github_read: (a) => `${String(a.repo ?? '?')} ${String(a.path ?? '')}`.trim(),
  github_list: (a) => `${String(a.repo ?? '?')} ${String(a.path ?? '')}`.trim(),
  github_open_pr: (a) => `opened a pull request in ${String(a.repo ?? '?')}`,
  github_merge_pr: (a) => `merged #${String(a.number ?? '?')} in ${String(a.repo ?? '?')}`,
  github_run_workflow: (a) => `started ${String(a.workflow ?? '?')} in ${String(a.repo ?? '?')}`,
};

function githubSummary(name: string, args: Record<string, unknown>): string {
  const form = SUMMARY_FORMS[name];
  return form ? form(args) : String(args.repo ?? '?');
}

async function listRepos(): Promise<string> {
  const repos = useGitHubRepos.getState().repos;
  return repos.length === 0 ? 'No repos are listed. Ask the person to add one in Settings > GitHub.' : repos.join('\n');
}

async function prList(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const prs = await api.listPullRequests(c);
  return prs.length === 0 ? 'No open pull requests.' : prs.map((p) => `#${p.number} ${p.title} (from ${p.head.ref}): ${p.html_url}`).join('\n');
}

async function workflowList(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const flows = await api.listWorkflows(c);
  return flows.length === 0 ? 'No workflows.' : flows.map((w) => `${w.name} (id ${w.id}, ${w.path}, ${w.state})`).join('\n');
}

async function runList(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const runs = await api.listRuns(c, text(args, 'branch') || undefined);
  if (runs.length === 0) return 'No runs.';
  return runs.slice(0, 10).map((r) => `${r.name} on ${r.head_branch}: ${r.conclusion ?? r.status} (${r.created_at}) ${r.html_url}`).join('\n');
}

const REPO_NEW_NAME = /^[A-Za-z0-9._-]{1,100}$/;

async function accountRepos(): Promise<string> {
  const token = await loadGitHubToken();
  if (!token) throw new Error('GitHub is not connected. Ask the person to add a token in Settings > GitHub.');
  const listed = new Set(useGitHubRepos.getState().repos.map((r) => r.toLowerCase()));
  const repos = await api.listAccountRepos(token);
  if (repos.length === 0) return 'No repos on this account.';
  return repos.slice(0, MAX_LIST_ITEMS).map((r) => `${r.full_name} (${r.private ? 'private' : 'public'}${listed.has(r.full_name.toLowerCase()) ? ', listed for Atlantis' : ''})`).join('\n');
}

async function createRepo(args: Record<string, unknown>): Promise<string> {
  const name = text(args, 'name');
  if (!REPO_NEW_NAME.test(name) || name === '.' || name === '..') throw new Error('Give the new repo a name with letters, numbers, dots, dashes or underscores.');
  const token = await loadGitHubToken();
  if (!token) throw new Error('GitHub is not connected. Ask the person to add a token in Settings > GitHub.');
  const description = text(args, 'description').slice(0, 200);
  if (!(await allowed('Create a private repo?', `Make a new PRIVATE repo named ${name} on your GitHub account${description ? ' ("'.concat(String(description), '")') : ''}, with a README. It is added to the repos Atlantis may use.`))) return DECLINED;
  const made = await api.createPrivateRepo(token, name, description);
  const problem = useGitHubRepos.getState().add(made.full_name);
  return `Created ${made.full_name} (private): ${made.html_url}.${problem ? ' It was not added to the list: '.concat(String(problem)) : ' It is on the list Atlantis may use.'}`;
}

async function status(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const [runs, prs] = await Promise.all([api.listRuns(c), api.listPullRequests(c)]);
  const latest = runs[0];
  const failed = runs.filter((r) => r.conclusion === 'failure').length;
  const lines = latest
    ? [`Latest run: ${latest.name} on ${latest.head_branch}: ${latest.conclusion ?? latest.status} (${latest.created_at}) ${latest.html_url}`, `Failed among the last ${runs.length}: ${failed}`]
    : ['No workflow runs yet.'];
  lines.push(`Open pull requests: ${prs.length}`);
  return lines.join('\n');
}

async function dispatchGitHubTool(name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'github_repos': return listRepos();
    case 'github_list': return listText(await api.listDirectory(await connect(args.repo), text(args, 'path'), text(args, 'ref') || undefined));
    case 'github_read': return readText(args);
    case 'github_write': return writeFile(args);
    case 'github_download': return downloadFile(args);
    case 'github_pull': return pullFiles(args);
    case 'github_upload': return uploadFile(args);
    case 'github_publish': return publishFiles(args);
    case 'github_prs': return prList(args);
    case 'github_open_pr': return openPr(args);
    case 'github_merge_pr': return mergePr(args);
    case 'github_workflows': return workflowList(args);
    case 'github_run_workflow': return runWorkflow(args);
    case 'github_runs': return runList(args);
    case 'github_account_repos': return accountRepos();
    case 'github_create_repo': return createRepo(args);
    case 'github_status': return status(args);
    default: throw new Error(`Atlantis has no GitHub tool named ${name}.`);
  }
}

/** Runs one github_* tool, logged in the activity screen. Failures come back as messages the model can act on. */
export function runGitHubTool(name: string, args: Record<string, unknown>): Promise<string> {
  return withActivity({ area: 'github', tool: name, summary: githubSummary(name, args), run: () => dispatchGitHubTool(name, args) });
}
