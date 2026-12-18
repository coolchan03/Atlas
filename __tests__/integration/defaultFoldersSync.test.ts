/**
 * The built-in folders (General Assistant, Language, Code Review, Writing Helper) exist on every phone with the
 * same ids. Each phone stamps them with the time it was installed, so a new phone's copy differs only by
 * those times. Syncing must not treat that as an edit: no "(sync conflict)" copies appear for folders that
 * were never changed.
 */
import { mergeProjects } from '../../src/services/nearbySync/merge';
import { useProjectStore } from '../../src/stores/projectStore';
import type { Project } from '../../src/types';

/** The same folders as another phone that installed Atlas on a different day. */
const installedOn = (projects: Project[], day: string): Project[] =>
  projects.map(p => ({ ...p, createdAt: `${day}T09:00:00.000Z`, updatedAt: `${day}T09:00:00.000Z` }));

it('does not make a sync conflict out of built-in folders that are empty on one phone', () => {
  const local = useProjectStore.getState().projects;
  const remote = installedOn(local, '2026-12-01');

  const merged = mergeProjects(local, remote);

  expect(merged.conflicts).toBe(0);
  expect(merged.items.filter(p => p.name.includes('(sync conflict)'))).toEqual([]);
  expect(merged.items.map(p => p.id).sort()).toEqual(local.map(p => p.id).sort());
});
