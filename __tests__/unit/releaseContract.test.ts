/**
 * The APK workflow stops a release when scripts/release/check-reconciled-release.cjs fails (for example when the
 * launcher icon and the splash picture differ). Running it here catches that before a release build is started.
 */
import { execFileSync } from 'child_process';
import path from 'path';

it('passes the release contract the APK workflow checks', () => {
  const out = execFileSync(process.execPath, [path.join(__dirname, '../../scripts/release/check-reconciled-release.cjs')], { encoding: 'utf8' });
  expect(out).toContain('Reconciled Atlas release contract passed');
});
