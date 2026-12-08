/** The GitHub folder holds one project per saved repo; a repo's project can be pointed at another repo; a removed repo loses its project. Real stores and screens. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), push: jest.fn(), goBack: jest.fn() }), useIsFocused: () => true }));

function setup() {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { useProjectStore } = require('../../../src/stores/projectStore');
  const { useGitHubRepos } = require('../../../src/services/github/githubRepos');
  const gh = require('../../../src/services/github/githubProjects');
  useProjectStore.setState({ projects: [] });
  useGitHubRepos.setState({ repos: ['octo/a', 'octo/b'] });
  return { rtl, React, useProjectStore, useGitHubRepos, gh };
}

it('shows a GitHub folder with one subfolder per saved repo', () => {
  const { rtl, React, gh } = setup();
  const { ProjectsScreen } = require('../../../src/screens/ProjectsScreen');
  gh.syncGitHubProjects(['octo/a', 'octo/b']);
  const folder = gh.githubFolder();
  const view = rtl.render(React.createElement(ProjectsScreen));
  expect(view.getByText('GitHub')).toBeTruthy();
  expect(view.queryByText('octo/a')).toBeNull();
  rtl.fireEvent.press(view.getByTestId(`toggle-folder-${folder.id}`));
  expect(view.getByText('octo/a')).toBeTruthy();
  expect(view.getByText('octo/b')).toBeTruthy();
});

it('points a repo project at another repo, and the old repo leaves the saved list', () => {
  const { rtl, React, useProjectStore, useGitHubRepos, gh } = setup();
  const { GitHubRepoSection } = require('../../../src/components/GitHubRepoSection');
  gh.syncGitHubProjects(['octo/a', 'octo/b']);
  const a = useProjectStore.getState().projects.find((p: { githubRepo?: string }) => p.githubRepo === 'octo/a');
  const view = rtl.render(React.createElement(GitHubRepoSection, { project: a }));
  expect(view.getByText('Repository: octo/a')).toBeTruthy();
  rtl.fireEvent.changeText(view.getByTestId('github-input'), 'octo/c');
  rtl.fireEvent.press(view.getByTestId('github-submit'));
  expect(view.getByText('Now pointing at octo/c.')).toBeTruthy();
  const repos = useProjectStore.getState().projects.map((p: { githubRepo?: string }) => p.githubRepo).filter(Boolean).sort();
  expect(repos).toEqual(['octo/b', 'octo/c']);
  expect(useGitHubRepos.getState().repos.sort()).toEqual(['octo/b', 'octo/c']);
});

it('removes the project of a repo that is no longer saved, and keeps the others', () => {
  const { useProjectStore, gh } = setup();
  gh.syncGitHubProjects(['octo/a', 'octo/b']);
  gh.syncGitHubProjects(['octo/b']);
  const repos = useProjectStore.getState().projects.map((p: { githubRepo?: string }) => p.githubRepo).filter(Boolean);
  expect(repos).toEqual(['octo/b']);
  require('../../../src/projects/undoProjectDelete').settleProjectDelete();
});

it('puts a repo project back in the GitHub folder when it has been moved out of it', () => {
  const { useProjectStore, gh } = setup();
  gh.syncGitHubProjects(['octo/a']);
  const a = useProjectStore.getState().projects.find((p: { githubRepo?: string }) => p.githubRepo === 'octo/a');
  useProjectStore.getState().updateProject(a.id, { parentId: undefined });
  gh.syncGitHubProjects(['octo/a']);
  expect(useProjectStore.getState().projects.find((p: { id: string }) => p.id === a.id)?.parentId).toBe(gh.githubFolder().id);
});
