/**
 * The git_pull_request tool: pushes a coding chat's git steps branch and opens a pull request, after the person says yes to
 * the exact branch, commits and files. Windows only. It never merges: that stays with the person.
 */
import type { ToolDefinition } from '../services/tools/types';
import { openStepsPullRequest } from './gitSteps';

export const GIT_STEPS_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'git_pull_request', name: 'git_pull_request', displayName: 'Open a pull request', windowsOnly: true, icon: 'git-pull-request',
    description: 'When a coding task in a git repo is finished: push this chat\'s branch (made by git steps, one commit per step) and open a pull request into the default branch. The user sees the commits and files and says yes first. Never merges.',
    parameters: {
      title: { type: 'string', description: 'Pull request title, one line', required: true },
      body: { type: 'string', description: 'What changed and how it was checked, in a few short lines' },
    },
  },
];

/** Opens the pull request on GitHub with the saved token, only for a repo listed in the GitHub screen. Null otherwise. */
async function openOnGitHub(repo: { owner: string; repo: string }, pr: { head: string; base: string; title: string; body: string }): Promise<string | null> {
  const { useGitHubRepos } = require('../services/github/githubRepos') as typeof import('../services/github/githubRepos');
  const { isAllowedRepo } = require('../services/github/githubPolicy') as typeof import('../services/github/githubPolicy');
  if (!isAllowedRepo(useGitHubRepos.getState().repos, `${repo.owner}/${repo.repo}`)) return null;
  const { loadGitHubToken } = require('../services/github/githubToken') as typeof import('../services/github/githubToken');
  const token = await loadGitHubToken();
  if (!token) return null;
  const { openPullRequest } = require('../services/github/githubApi') as typeof import('../services/github/githubApi');
  return (await openPullRequest({ token, ...repo }, pr)).html_url;
}

export async function runGitPullRequestTool(args: Record<string, unknown>, chatId: string | undefined): Promise<string> {
  const { shellAvailable, runShellCommand } = require('../services/tools/shellTool') as typeof import('../services/tools/shellTool');
  const { useWorkFolder } = require('./workFolder') as typeof import('./workFolder');
  const folder = useWorkFolder.getState().folder;
  if (!shellAvailable()) return 'Pull requests from git steps need the Windows app.';
  if (!folder || !chatId) return 'Choose a work folder in Coding rules first: git steps work in that folder.';
  const DT = require('../atlasTools/deviceTools') as typeof import('../atlasTools/deviceTools');
  return openStepsPullRequest({
    chatId, folder, title: typeof args.title === 'string' ? args.title : '', body: typeof args.body === 'string' ? args.body : '',
    run: runShellCommand, confirm: DT.confirm, open: openOnGitHub,
  });
}
