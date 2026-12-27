/** AG-004: Android Agent Mode scope is explicit and never requests AccessibilityService or fake taps. */
import * as fs from 'fs';
import * as path from 'path';
import {
  ANDROID_AGENT_LIMITATION, agentModeLimitationLine, agentModeScope,
} from '../../../src/platform/agentScope';

const ANDROID_ROOT = path.resolve(__dirname, '..', '..', '..', 'android', 'app', 'src', 'main');

function kotlinFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...kotlinFiles(full));
    else if (entry.name.endsWith('.kt')) out.push(full);
  }
  return out;
}

describe('Agent Mode scope (AG-004)', () => {
  it('lists compliant Android paths and blocks cross-app control', () => {
    const scope = agentModeScope('android');
    expect(scope.externalAppControl).toBe('none');
    expect(scope.accessibilityServiceRequested).toBe(false);
    expect(scope.permitted.join(' ')).toMatch(/First-party Atlantis tools/);
    expect(scope.permitted.join(' ')).toMatch(/share sheet/i);
    expect(scope.permitted.join(' ')).toMatch(/Storage Access Framework/);
    expect(scope.permitted.join(' ')).toMatch(/handoff/i);
    expect(scope.notPermitted.join(' ')).toMatch(/Controlling other installed apps/);
    expect(scope.notPermitted.join(' ')).toMatch(/AccessibilityService/);
    expect(scope.summary).toMatch(/cannot control other installed apps/i);
    expect(scope.summary).toMatch(/never requests AccessibilityService/i);
    expect(scope.summary).toMatch(/Nothing is sent until you pick an app and press Send/i);
    expect(scope.handoff).toMatch(/share sheet/i);
  });

  it('does not advertise Android-style limits on Windows or the web', () => {
    const windows = agentModeScope('windows');
    expect(windows.externalAppControl).toBe('windows-screen-grant');
    expect(windows.accessibilityServiceRequested).toBe(false);
    expect(windows.summary).toMatch(/host grant/);
    const web = agentModeScope('web');
    expect(web.externalAppControl).toBe('in-app-browser');
    expect(web.summary).toMatch(/cannot press buttons or fill forms/);
    expect(agentModeLimitationLine('android')).toBe(ANDROID_AGENT_LIMITATION);
    expect(agentModeLimitationLine('web')).toMatch(/cannot press buttons/i);
    expect(agentModeLimitationLine('windows')).toMatch(/host grant/);
  });

  it('has no AccessibilityService declaration or fake-tap API anywhere in the Android app', () => {
    const manifest = fs.readFileSync(path.join(ANDROID_ROOT, 'AndroidManifest.xml'), 'utf8');
    expect(manifest).not.toMatch(/BIND_ACCESSIBILITY_SERVICE|AccessibilityService|performGlobalAction/);
    const files = kotlinFiles(path.join(ANDROID_ROOT, 'java'));
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      expect(source).not.toMatch(/AccessibilityService|BIND_ACCESSIBILITY_SERVICE|performGlobalAction|dispatchGesture/);
    }
    const preflight = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', 'src', 'goals', 'agentPreflight.ts'), 'utf8');
    expect(preflight).not.toMatch(/requestAccessibility|AccessibilityService\\.request|enableAccessibility/);
    expect(preflight).toMatch(/does not use AccessibilityService/);
  });
});
