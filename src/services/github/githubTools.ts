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

async function writeFile(args: Record<string, unknown>): Promise<string> {
  const c = await connect(args.repo);
  const path = text(args, 'path');
  const problem = pathProblem(path);
  if (problem) throw new Error(problem);
  const body = String(args.text ?? '');
  if (body.length > MAX_WRITE_CHARS) throw new Error(`The file is too long (over ${MAX_WRITE_CHARS} characters). Split the change.`);
  const bytes = utf8Bytes(body);
  if (!checkGithubWrite({ kind: 'create', bytes }).ok) throw new Error(`The file is too large to write (over ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB).`);
  const message = text(args, 'message') || 'Update from Atlantis';
  const info = await api.getRepo(c);
  const branch = text(args, 'branch') || newBranchName(message);
  const branchProblem = branchWriteProblem(branch, info.default_branch);
  if (branchProblem) throw new Error(branchProblem);
  const workflowNote = touchesWorkflow(path) ? ' This changes a GitHub workflow file, which can run code on GitHub.' : '';
  const yes = await allowed(
    'Change a file on GitHub?',
    `Write ${body.length} characters to ${path} in ${c.owner}/${c.repo}, on branch ${branch} (made if it is new). The default branch ${info.default_branch} is not touched.${workflowNote}`,
  );
  if (!yes) return DECLINED;
  await api.ensureBranch(c, branch, info.default_branch);
  const sha = await api.fileShaOnBranch(c, path, branch);
  // The person's yes above is the confirmation for an overwrite; the shared rule enforces it at the write.
  const verdict = checkGithubWrite(sha ? { kind: 'overwrite', bytes, confirmed: yes } : { kind: 'create', bytes });
  if (!verdict.ok) throw new Error('Atlantis needs your confirmation before it overwrites a file.');
  const url = await api.putFile(c, { path, text: body, message, branch, sha });
  return `Committed ${path} on branch ${branch}: ${url}. Open a pull request with github_open_pr only when the person asks.`;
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

/** One line for the activity log. File contents are never logged. */
function githubSummary(name: string, args: Record<string, unknown>): string {
  const repo = String(args.repo ?? '?');
  if (name === 'github_repos') return 'listed repos';
  if (name === 'github_create_repo') return `created a private repo ${String(args.name ?? '?')}`;
  if (name === 'github_write') return `wrote ${String(args.path ?? '?')} in ${repo}`;
  if (name === 'github_read' || name === 'github_list') return `${repo} ${String(args.path ?? '')}`.trim();
  if (name === 'github_open_pr') return `opened a pull request in ${repo}`;
  if (name === 'github_merge_pr') return `merged #${String(args.number ?? '?')} in ${repo}`;
  if (name === 'github_run_workflow') return `started ${String(args.workflow ?? '?')} in ${repo}`;
  return repo;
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
