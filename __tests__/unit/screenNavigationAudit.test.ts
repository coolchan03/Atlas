import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { auditProject, parseNavigatorRoutes, styledTextCandidates } = require('../../scripts/audit-screen-navigation.cjs');

describe('screen navigation static audit helpers', () => {
  it('reads stack routes including multi-line component declarations and reports a missing component', () => {
    const source = [
      '<RootStack.Screen name="Home" component={HomeScreen} />',
      '<RootStack.Screen\n  name="About"\n  component={About as any}\n/>',
      '<RootStack.Screen name="Broken" />',
    ].join('\n');
    expect(parseNavigatorRoutes(source)).toEqual([
      { name: 'Home', component: 'HomeScreen', kind: 'stack' },
      { name: 'About', component: 'About', kind: 'stack' },
      { name: 'Broken', component: null, kind: 'stack' },
    ]);
  });

  it('flags a text style without a color and an unthemed Text, but not an inline colored Text', () => {
    const source = [
      'const View = () => <>',
      '  <Text style={styles.title}>Title</Text>',
      '  <Text style={styles.note}>Same dark text</Text>',
      '  <Text style={[styles.body, { color: colors.text }]}>Readable</Text>',
      '</>;',
      'const styles = StyleSheet.create({',
      '  title: { fontSize: 18, fontWeight: "400" },',
      '  note: { fontSize: 12 },',
      '  body: { fontSize: 12, color: colors.text },',
      '});',
    ].join('\n');
    const found = styledTextCandidates(source, []);
    expect(found).toEqual([
      { line: 2, reason: 'text-style-without-color', styles: ['title'] },
      { line: 3, reason: 'text-style-without-color', styles: ['note'] },
    ]);
  });

  it('audits a project folder: resolves stack, barrel and registered screens, and keeps device proof pending', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-screen-audit-'));
    const write = (rel: string, text: string) => {
      const file = path.join(root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    };
    try {
      write('src/navigation/AppNavigator.tsx', [
        "import { HomeScreen } from './HomeScreen';",
        "import { StatsScreen } from '../screens';",
        'export const Navigator = () => <RootStack.Navigator>',
        '  <RootStack.Screen name="Home" component={HomeScreen} />',
        '  <RootStack.Screen name="Stats" component={StatsScreen} />',
        '</RootStack.Navigator>;',
      ].join('\n'));
      write('src/navigation/HomeScreen.tsx', [
        'const useTheme = () => ({ colors: { text: "#111" } });',
        'export const HomeScreen = () => { const { colors } = useTheme(); return <Text style={styles.title}>{colors.text}</Text>; };',
        'const styles = StyleSheet.create({',
        '  title: { fontSize: 18 },',
        '});',
      ].join('\n'));
      write('src/screens/index.ts', "export { StatsScreen } from './StatsScreen';\n");
      write('src/screens/StatsScreen.tsx', [
        "import { useTheme } from '../theme';",
        'export const StatsScreen = () => { const { colors } = useTheme(); return <Text style={[styles.title, { color: colors.text }]}>Stats</Text>; };',
        'const styles = StyleSheet.create({',
        '  title: { color: colors.text, fontSize: 18 },',
        '});',
      ].join('\n'));
      write('src/ExtraScreen.tsx', 'export const ExtraScreen = () => null;\n');
      write('src/extraScreens.ts', "import { ExtraScreen } from './ExtraScreen';\nregisterScreen({ name: 'Extra', component: ExtraScreen });\n");
      write('src/UnusedScreen.tsx', [
        'export const UnusedScreen = () => <Text>Plain</Text>;',
        'const styles = StyleSheet.create({',
        '  blank: { fontSize: 12 },',
        '});',
      ].join('\n'));

      const audit = auditProject(root, { includeGit: false });
      expect(audit.summary).toMatchObject({
        stackRoutes: 2, registeredRoutes: 1, totalRoutes: 3,
        missingMappings: 0, duplicateRouteNames: 0, screenFiles: 4, mappedScreenFiles: 3, unmappedScreenFiles: 1,
      });
      expect(audit.checks.failed).toBe(false);
      expect(audit.routes.map((r: any) => r.name)).toEqual(['Extra', 'Home', 'Stats']);
      expect(audit.routes.find((r: any) => r.name === 'Stats')).toMatchObject({ mapping: 'resolved', file: 'src/screens/StatsScreen.tsx', themeStatus: 'theme-hook', textReviewCandidates: 0, deviceVerification: 'pending' });
      expect(audit.routes.find((r: any) => r.name === 'Home')).toMatchObject({ mapping: 'resolved', textReviewCandidates: 1, deviceVerification: 'pending' });
      expect(audit.unmappedScreenFiles.map((r: any) => r.file)).toEqual(['src/UnusedScreen.tsx']);
      expect(audit.summary.deviceVerified).toBe(0);
      expect(auditProject(root, { includeGit: false })).toEqual(audit);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
