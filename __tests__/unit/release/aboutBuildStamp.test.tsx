/** Audit AG-020: About surfaces the build source stamp with explicit unknown and verified states. */
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));
jest.mock('llama.rn', () => ({ BuildInfo: { number: 'test' }, getBackendDevicesInfo: jest.fn(async () => []) }));
jest.mock('../../../src/hooks/useFocusTrigger', () => ({ useFocusTrigger: () => 0 }));
jest.mock('../../../src/components/AnimatedListItem', () => ({
  AnimatedListItem: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../src/components/ModelGpuTest', () => ({ ModelGpuTest: () => null }));
jest.mock('../../../src/components/settings/AppUpdateCard', () => ({ AppUpdateCard: () => null }));
jest.mock('../../../src/atlasTools/diagnostics', () => ({ gatherDiagnostics: jest.fn(async () => '') }));
jest.mock('../../../src/atlasTools/supportReport', () => ({ gatherSupportReport: jest.fn(async () => ''), shareSupportReport: jest.fn(async () => true) }));

import { AboutScreen } from '../../../src/screens/AboutScreen';

const COMMIT = '546b344f4c355b6e191ee55cd163d6b9d126bb91';
const savedEnv = Object.fromEntries(Object.keys(process.env).filter((key) => key.startsWith('ATLAS_BUILD_')).map((key) => [key, process.env[key]]));

function clearBuildEnv(): void {
  for (const key of Object.keys(process.env)) if (key.startsWith('ATLAS_BUILD_')) delete process.env[key];
}

afterEach(() => {
  clearBuildEnv();
  Object.assign(process.env, savedEnv);
});

function stampLines(screen: ReturnType<typeof render>): string[] {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((index) => String(screen.getByTestId(`about-build-stamp-line-${index}`).props.children));
}

it('shows unknown provenance for an unstamped development build', () => {
  clearBuildEnv();
  const screen = render(<AboutScreen />);
  expect(screen.getByTestId('about-build-stamp')).toBeTruthy();
  const lines = stampLines(screen);
  expect(lines[0]).toContain('Source commit: not recorded in this build');
  expect(lines[1]).toContain('Version: not recorded in this build');
  expect(lines[3]).toContain('Artifact: not stamped');
  expect(lines[4]).toContain('Signature: not recorded');
  expect(lines[5]).toContain('Checks: not all checks recorded');
  expect(lines[6]).toContain('Provenance: unknown');
  expect(lines[7]).toContain('This is a development or placeholder build: no source commit is stamped. About cannot confirm the commit, artifact hash or checks.');
  expect(lines.join(' ')).not.toContain('Provenance: verified');
});

it('shows commit, artifact, signature and pass status when build-time metadata is supplied', () => {
  clearBuildEnv();
  Object.assign(process.env, {
    ATLAS_BUILD_COMMIT: COMMIT, ATLAS_BUILD_BRANCH: 'fix/audit-nbug-updates', ATLAS_BUILD_TIME: '2026-12-25T10:00:00.000Z',
    ATLAS_BUILD_PLATFORM: 'android', ATLAS_BUILD_VERSION: '0.0.605',
    ATLAS_BUILD_ARTIFACT_NAME: 'Atlantis-0.0.605.apk', ATLAS_BUILD_ARTIFACT_BYTES: '1200',
    ATLAS_BUILD_ARTIFACT_SHA256: 'a'.repeat(64),
    ATLAS_BUILD_SIGNATURE_STATUS: 'verified', ATLAS_BUILD_SIGNATURE_DETAIL: 'apksigner verify --print-certs',
    ATLAS_BUILD_CHECKS: 'typecheck=pass,lint=pass,unitTests=pass,integrationTests=pass,deviceTests=pass',
  });
  const screen = render(<AboutScreen />);
  const lines = stampLines(screen);
  expect(lines[0]).toContain('Source commit: 546b344f4c35 (fix/audit-nbug-updates)');
  expect(lines[1]).toContain('Version: 0.0.605');
  expect(lines[2]).toContain('Built: 2026-12-25T10:00:00.000Z on Android');
  expect(lines[3]).toContain('Atlantis-0.0.605.apk (1200 bytes, SHA-256 aaaaaaaaaaaaaaaa…)');
  expect(lines[4]).toContain('Signature: verified (apksigner verify --print-certs)');
  expect(lines[5]).toContain('Checks: all recorded checks passed');
  expect(lines[6]).toContain('Provenance: verified');
  expect(lines[7]).toContain('This build carries a complete source stamp.');
});
