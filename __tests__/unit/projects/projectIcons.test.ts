import { isProjectIcon, projectIconName, PROJECT_ICON_OPTIONS } from '../../../src/projects/projectIcons';

it('offers a set of Feather icons and picks a chosen icon, folder fallback or lock', () => {
  expect(PROJECT_ICON_OPTIONS.length).toBeGreaterThan(10);
  expect(PROJECT_ICON_OPTIONS.every((option) => isProjectIcon(option.id))).toBe(true);
  expect(isProjectIcon('not-an-icon')).toBe(false);
  expect(projectIconName({ iconName: 'book' })).toBe('book');
  expect(projectIconName({})).toBeNull();
  expect(projectIconName({}, true)).toBe('folder');
  expect(projectIconName({ iconName: 'book', pinVerifier: 'v' })).toBe('lock');
});
