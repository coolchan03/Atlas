import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..', '..', '..');

describe('startup screen loading', () => {
  const navigator = fs.readFileSync(path.join(root, 'src/navigation/AppNavigator.tsx'), 'utf8');
  const lazy = fs.readFileSync(path.join(root, 'src/navigation/lazyScreens.ts'), 'utf8');

  it('keeps rare screens out of the AppNavigator module and loads each from its own file', () => {
    expect(navigator).not.toMatch(/from '\.\.\/screens'/);
    expect(lazy).not.toMatch(/require\('\.\.\/screens'\)/);
    const loaders = lazy.match(/lazyScreen\(\(\) => Promise\.resolve\(require\('/g) ?? [];
    expect(loaders.length).toBeGreaterThanOrEqual(100);
  });

  it('still has a route for the core screens without waiting for a module load', () => {
    for (const name of ['OnboardingScreen', 'ModelDownloadScreen', 'HomeScreen', 'ModelsScreen', 'SettingsScreen', 'ChatsListScreen', 'ComposeScreen']) {
      expect(navigator).toMatch(new RegExp(`import \\{ ${name} \\}`));
    }
    expect(navigator).toMatch(/const MainTabs\b/);
  });
});
