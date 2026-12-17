/** The github_* tool definitions the model sees. Behaviour lives in githubTools.ts. */
import { ToolDefinition } from '../tools/types';

export const GITHUB_TOOL_SPECS: ToolDefinition[] = [
  {
    id: 'github_repos',
    name: 'github_repos',
    displayName: 'GitHub repos',
    icon: 'github',
    description:
      'List the GitHub repos the person has allowed Atlantis to use. Call it first when you are unsure which repo to use.',
    requiresNetwork: true,
    parameters: {},
  },
  {
    id: 'github_list',
    name: 'github_list',
    displayName: 'List GitHub folder',
    icon: 'folder',
    description:
      'List the files and folders in a folder of an allowed repo, on its default branch unless a ref is given.',
    requiresNetwork: true,
    parameters: {
      repo: {
        type: 'string',
        description: 'The repo as owner/name, from github_repos.',
        required: true,
      },
      path: {
        type: 'string',
        description: 'The folder inside the repo. Leave empty for the top.',
        required: false,
      },
      ref: {
        type: 'string',
        description: 'A branch or commit. Optional.',
        required: false,
      },
    },
  },
  {
    id: 'github_read',
    name: 'github_read',
    displayName: 'Read a GitHub file',
    icon: 'file-text',
    description:
      'Read one text file from an allowed repo. Returns its text and its sha, which github_write needs to change it.',
    requiresNetwork: true,
    parameters: {
      repo: {
        type: 'string',
        description: 'The repo as owner/name, from github_repos.',
        required: true,
      },
      path: {
        type: 'string',
        description: 'The file path inside the repo, e.g. src/app.ts.',
        required: true,
      },
      ref: {
        type: 'string',
        description: 'A branch or commit. Optional.',
        required: false,
      },
    },
  },
  {
    id: 'github_write',
    name: 'github_write',
    displayName: 'Change a GitHub file',
    icon: 'edit',
    description:
      'Write a whole text file in an allowed repo. Atlantis puts the change on a new atlas/ branch (or a named atlas/ branch) and never touches the default branch. The person must say yes first. Give the full new text of the file.',
    requiresNetwork: true,
    parameters: {
      repo: {
        type: 'string',
        description: 'The repo as owner/name, from github_repos.',
        required: true,
      },
      path: {
        type: 'string',
        description: 'The file path inside the repo.',
        required: true,
      },
      text: {
        type: 'string',
        description: 'The full new text of the file.',
        required: true,
      },
      message: {
        type: 'string',
        description: 'A short commit message.',
        required: true,
      },
      branch: {
        type: 'string',
        description:
          'An atlas/ branch name. Optional: Atlantis makes one when left out.',
        required: false,
      },
    },
  },
  {
    id: 'github_prs',
    name: 'github_prs',
    displayName: 'List pull requests',
    icon: 'git-pull-request',
    description: 'List the open pull requests of an allowed repo.',
    requiresNetwork: true,
    parameters: {
      repo: {
        type: 'string',
        description: 'The repo as owner/name, from github_repos.',
        required: true,
      },
    },
  },
  {
    id: 'github_open_pr',
    name: 'github_open_pr',
    displayName: 'Open a pull request',
    icon: 'git-pull-request',
    description:
      "Open a pull request into the default branch from one of Atlantis's atlas/ branches. The person must say yes first.",
    requiresNetwork: true,
    parameters: {
      repo: {
        type: 'string',
        description: 'The repo as owner/name, from github_repos.',
        required: true,
      },
      branch: {
        type: 'string',
        description: 'The atlas/ branch to open from.',
        required: true,
      },
      title: {
        type: 'string',
        description: 'The pull request title.',
        required: true,
      },
      body: {
        type: 'string',
        description: 'What the change does and why.',
        required: false,
      },
    },
  },
  {
    id: 'github_merge_pr',
    name: 'github_merge_pr',
    displayName: 'Merge a pull request',
    icon: 'git-merge',
    description:
      'Merge a pull request that Atlantis opened from its own atlas/ branch. Other pull requests are refused. The person must say yes first.',
    requiresNetwork: true,
    parameters: {
      repo: {
        type: 'string',
        description: 'The repo as owner/name, from github_repos.',
        required: true,
      },
      number: {
        type: 'number',
        description: 'The pull request number.',
        required: true,
      },
    },
  },
  {
    id: 'github_workflows',
    name: 'github_workflows',
    displayName: 'List workflows',
    icon: 'play-circle',
    description: 'List the GitHub Actions workflows of an allowed repo.',
    requiresNetwork: true,
    parameters: {
      repo: {
        type: 'string',
        description: 'The repo as owner/name, from github_repos.',
        required: true,
      },
    },
  },
  {
    id: 'github_run_workflow',
    name: 'github_run_workflow',
    displayName: 'Start a workflow',
    icon: 'play',
    description:
      'Start a GitHub Actions workflow that accepts manual runs, on a branch. The person must say yes first. Workflows can run code on GitHub, so only start one the person asked for.',
    requiresNetwork: true,
    parameters: {
      repo: {
        type: 'string',
        description: 'The repo as owner/name, from github_repos.',
        required: true,
      },
      workflow: {
        type: 'string',
        description: 'The workflow file name, e.g. ci.yml, or its id.',
        required: true,
      },
      ref: {
        type: 'string',
        description: 'The branch to run it on.',
        required: true,
      },
      inputs: {
        type: 'object',
        description:
          'Input values for the workflow, as key and text value pairs. Optional.',
        required: false,
      },
    },
  },
  {
    id: 'github_runs',
    name: 'github_runs',
    displayName: 'Check workflow runs',
    icon: 'activity',
    description:
      'List the latest workflow runs of an allowed repo, with their results. Optionally only those on one branch.',
    requiresNetwork: true,
    parameters: {
      repo: {
        type: 'string',
        description: 'The repo as owner/name, from github_repos.',
        required: true,
      },
      branch: {
        type: 'string',
        description: 'Only runs on this branch. Optional.',
        required: false,
      },
    },
  },
  {
    id: 'github_account_repos',
    name: 'github_account_repos',
    displayName: 'List the account repos',
    icon: 'list',
    description:
      'List the repos the person can reach on GitHub (their own and their organizations), so you can say which ones exist before they list one. Listing a repo in Settings is still up to the person.',
    requiresNetwork: true,
    parameters: {},
  },
  {
    id: 'github_create_repo',
    name: 'github_create_repo',
    displayName: 'Create a private repo',
    icon: 'plus-square',
    description:
      "Create a new PRIVATE repo on the person's GitHub account with a README, and add it to the repos Atlantis may use. Asks the person first. Only when they ask for a new repo.",
    requiresNetwork: true,
    parameters: {
      name: { type: 'string', description: 'The new repo name, letters, numbers, dots, dashes and underscores', required: true },
      description: { type: 'string', description: 'A short description. Optional.', required: false },
    },
  },
  {
    id: 'github_status',
    name: 'github_status',
    displayName: 'Repo status',
    icon: 'activity',
    description:
      'Say how an allowed repo is doing on GitHub: the latest workflow run (for example the APK build) and whether it failed, and how many pull requests are open.',
    requiresNetwork: true,
    parameters: {
      repo: { type: 'string', description: 'The repo as owner/name, from github_repos.', required: true },
    },
  },
];
