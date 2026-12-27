import { execFileSync } from 'node:child_process';
import path from 'node:path';

const script = path.join(__dirname, '..', '..', '..', 'scripts', 'audit-screen-navigation.cjs');

describe('screen navigation static audit (NBUG-16 support)', () => {
  it('lists the real routes and screen sources without claiming device proof', () => {
    const text = execFileSync(process.execPath, [script, '--json'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    const audit = JSON.parse(text);
    expect(audit.summary.totalRoutes).toBeGreaterThanOrEqual(150);
    expect(audit.summary.screenFiles).toBeGreaterThanOrEqual(155);
    expect(audit.summary.missingMappings).toBe(0);
    expect(audit.summary.duplicateRouteNames).toBe(0);
    expect(audit.checks.failed).toBe(false);
    expect(audit.routes.every((r: any) => r.deviceVerification === 'pending')).toBe(true);
    expect(audit.summary.deviceVerified).toBe(0);
    expect(audit.limitations.join(' ')).toMatch(/deviceVerification stays pending/);
    const stats = audit.routes.find((r: any) => r.name === 'Statistics');
    expect(stats).toMatchObject({ kind: 'stack', mapping: 'resolved', file: 'src/screens/StatisticsScreen.tsx' });
    expect(audit.routes.find((r: any) => r.name === 'Channels')).toMatchObject({ kind: 'registered', mapping: 'resolved', file: 'src/messaging/channels/ChannelsScreen.tsx' });
  });
});
