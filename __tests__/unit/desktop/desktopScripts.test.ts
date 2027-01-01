/**
 * The Windows app's own checks (flash-drive mode, local search, screen control) are plain Node scripts in desktop/test.
 * Running them here keeps them in the main test run.
 */
import { execFileSync } from 'child_process';
import path from 'path';

const run = (name: string) => execFileSync(process.execPath, ['--no-warnings', path.join(__dirname, '../../../desktop/test', name)], { encoding: 'utf8', timeout: 60000 });

describe('Windows app scripts', () => {
  it('flash-drive mode keeps every folder beside the app', () => {
    expect(run('portable-test.cjs')).toContain('portable-test: updates ok');
  });
  it('a portable copy updates itself from the release asset and restarts', () => {
    expect(run('portable-update-test.cjs')).toContain('portable-update-test: ok');
  });
  it('local search, screen control and VS Code rules hold', () => {
    expect(run('extras-test.cjs')).toContain('extras-test ok');
  });
  it('reads the running llama-server memory for Diagnostics without pasting ids into the script', () => {
    expect(run('llama-memory-test.cjs')).toContain('llama-memory-test ok');
  });
  it('hardens screen control: observation ids, password and UAC refusal, readback and receipts', () => {
    expect(run('screen-safety-test.cjs')).toContain('screen-safety-test ok');
    expect(run('screen-hardening-test.cjs')).toContain('screen-hardening-test ok');
    expect(run('screen-geometry-provenance-test.cjs')).toContain('screen-geometry-provenance-test ok');
  });
  it('keeps saved Windows window bounds inside the current displays', () => {
    expect(run('window-bounds-test.cjs')).toContain('window-bounds-test ok');
  });
  it('finds installed apps in the Start menu shortcuts by name', () => {
    expect(run('screen-launch-app-test.cjs')).toContain('screen-launch-app-test ok');
  });
  it('allows the browser guest webview and validates screenshot data URLs for OCR', () => {
    expect(run('browser-webview-test.cjs')).toContain('browser-webview-test ok');
    expect(run('browser-visual-test.cjs')).toContain('browser-visual-test ok');
  });
});
