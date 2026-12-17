/**
 * The GitHub folder in Projects: one project per saved repo, inside one folder. This keeps that list in step with the saved repos:
 * a repo that is saved gets a project, a repo that is removed loses its project (the delete can be undone for a few seconds).
 * Changing a project's repo swaps the saved repo it stands for. Creating a repo makes a private one in the account and saves it.
 */
import { useProjectStore } from '../../stores/projectStore';
import { deleteProjectWithUndo } from '../../projects/undoProjectDelete';
import { useGitHubRepos } from './githubRepos';
import { loadGitHubToken } from './githubToken';
import { createPrivateRepo } from './githubApi';
import { parseRepo } from './githubPolicy';
import type { Project } from '../../types';

export const GITHUB_FOLDER_NAME = 'GitHub';
const sameRepo = (a: string | undefined, b: string): boolean => (a ?? '').toLowerCase() === b.toLowerCase();

export const githubFolder = (): Project | undefined => useProjectStore.getState().projects.find((p) => p.githubFolder);
export const repoProjects = (): Project[] => useProjectStore.getState().projects.filter((p) => !!p.githubRepo);

/** Set while a repo change is applied in several steps, so the list watcher does not act on a half-finished change. */
let busy = false;

/** Makes the GitHub folder hold exactly one project for each saved repo. Safe to run more than once. */
export function syncGitHubProjects(repos: string[]): void {
  const store = useProjectStore.getState();
  if (repos.length === 0) {
    // No saved repos: the repo projects go; the folder itself stays so its New repo option is still there.
    for (const p of repoProjects()) deleteOne(p);
    return;
  }
  for (const p of repoProjects()) if (!repos.some((r) => sameRepo(p.githubRepo, r))) deleteOne(p);
  const folder = githubFolder() ?? store.createProject({ name: GITHUB_FOLDER_NAME, description: 'One folder per GitHub repo Atlantis can use.', systemPrompt: '', githubFolder: true });
  // A repo project moved out of the folder (say, the folder was deleted and its contents moved up) goes back in.
  for (const p of repoProjects()) if (p.parentId !== folder.id) useProjectStore.getState().updateProject(p.id, { parentId: folder.id });
  for (const repo of repos) {
    if (repoProjects().some((p) => sameRepo(p.githubRepo, repo))) continue;
    useProjectStore.getState().createProject({ name: repo, description: '', systemPrompt: '', parentId: folder.id, githubRepo: repo });
  }
}

function deleteOne(project: Project): void {
  try { deleteProjectWithUndo(project.id); } catch { /* a protected project is never a GitHub project; leave it if it is */ }
}

let started = false;
/** Both stores load their saved state asynchronously. Until both have, the repo list can look empty, which would delete every repo project. */
const ready = (): boolean => useGitHubRepos.persist.hasHydrated() && useProjectStore.persist.hasHydrated();
function syncWhenReady(): void {
  if (ready()) syncGitHubProjects(useGitHubRepos.getState().repos);
}

/** Keeps the GitHub folder in step with the saved repos: once both stores have loaded, and whenever the list changes after that. */
export function startGitHubProjectSync(): void {
  if (started) return;
  started = true;
  useGitHubRepos.persist.onFinishHydration(syncWhenReady);
  useProjectStore.persist.onFinishHydration(syncWhenReady);
  useGitHubRepos.subscribe((st, prev) => {
    if (!busy && ready() && st.repos !== prev.repos) syncGitHubProjects(st.repos);
  });
  syncWhenReady();
}

/**
 * Points a repo project at another repo. The old repo leaves the saved list and the new one joins it, so the folder keeps one
 * project per saved repo. Returns a message for the person when the change is refused, or null when it was made.
 */
export function changeProjectRepo(projectId: string, input: string): string | null {
  const parsed = parseRepo(input);
  if (!parsed) return 'Write the repo as owner/name, for example octocat/hello-world.';
  const project = useProjectStore.getState().getProject(projectId);
  if (!project?.githubRepo) return 'This project is not linked to a GitHub repo.';
  if (sameRepo(project.githubRepo, parsed.full)) return null;
  if (repoProjects().some((p) => p.id !== projectId && sameRepo(p.githubRepo, parsed.full))) return `${parsed.full} already has a project in the GitHub folder.`;
  const old = project.githubRepo;
  busy = true;
  try {
    useProjectStore.getState().updateProject(projectId, { githubRepo: parsed.full, name: parsed.full });
    useGitHubRepos.getState().remove(old);
    useGitHubRepos.getState().add(parsed.full);
  } finally {
    busy = false;
  }
  syncGitHubProjects(useGitHubRepos.getState().repos);
  return null;
}

/** Makes a private repo in the account and saves it, so it gets its own project in the GitHub folder. Throws the GitHub error on failure. */
export async function createRepoInFolder(name: string): Promise<string | null> {
  const clean = name.trim();
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(clean)) return 'Use letters, numbers, dots, dashes or underscores for the repo name.';
  const token = await loadGitHubToken();
  if (!token) return 'Save a GitHub token first, in GitHub settings.';
  const made = await createPrivateRepo(token, clean, '');
  return useGitHubRepos.getState().add(made.full_name);
}
