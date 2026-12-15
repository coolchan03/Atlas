import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const { runSonar, scannerPath } = require('../../scripts/run-sonar.cjs') as {
      runSonar: (options: { token: string; root?: string; platform?: string; spawn?: (...args: unknown[]) => unknown; args?: string[]; scanner?: string }) => number;
  scannerPath: (root: string, platform: string) => string | null;
};

describe('Sonar launcher', () => {
  it('uses the Windows .cmd scanner installed in node_modules', () => {
    const root = mkdtempSync(join(tmpdir(), 'atlas-sonar-'));
    const bin = join(root, 'node_modules', '.bin');
    mkdirSync(bin, { recursive: true });
    const scanner = join(bin, 'sonar-scanner.cmd');
    writeFileSync(scanner, '');
    try { expect(scannerPath(root, 'win32')).toBe(scanner); }
    finally { rmSync(root, { recursive: true, force: true }); }
  });

  it('skips cleanly without a token and never starts the scanner', () => {
    const spawn = jest.fn();
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      expect(runSonar({ token: '', spawn })).toBe(0);
      expect(spawn).not.toHaveBeenCalled();
    } finally { write.mockRestore(); }
  });

  it('treats server-owned automatic analysis as a successful local skip', () => {
    const spawn = jest.fn(() => ({ status: 1, stdout: '', stderr: 'running manual analysis while Automatic Analysis is enabled' }));
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      expect(runSonar({ token: 'test-token', root: '.', platform: 'linux', scanner: 'sonar-scanner', spawn })).toBe(0);
      expect(spawn).toHaveBeenCalledTimes(1);
    }
    finally { write.mockRestore(); }
  });
});
