'use strict';
// Protected Windows system paths: every case is refused before a process starts or a file changes.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const pp = require('../lib/protectedPaths.cjs');
const diskfs = require('../lib/diskfs.cjs');
const shell = require('../lib/shell.cjs');
const runps = require('../lib/runps.cjs');

const blocked = (p) => assert.ok(pp.protectedReason(p), `expected blocked: ${p}`);
const allowed = (p) => assert.strictEqual(pp.protectedReason(p), null, `expected allowed: ${p}`);

// Core protected areas on every volume.
for (const p of [
  'C:\\Windows', 'c:\\windows\\', 'C:/Windows/System32', 'C:\\WINDOWS\\system32\\cmd.exe',
  'C:\\Windows\\SysWOW64', 'C:\\Windows\\WinSxS', 'C:\\Program Files\\WindowsApps',
  'C:\\Program Files (x86)\\WindowsApps', 'D:\\Windows', 'E:\\System32', 'D:\\SysWOW64',
  'D:\\WinSxS', 'D:\\WindowsApps', 'C:\\Boot', 'C:\\Recovery', 'C:\\EFI',
  'C:\\System Volume Information', 'C:\\$Recycle.Bin', 'C:\\pagefile.sys', 'C:\\hiberfil.sys',
  'C:\\swapfile.sys', 'C:\\bootmgr', 'C:\\Windows.old', 'C:\\ProgramData\\Microsoft\\Windows',
  'C:\\ProgramData\\Microsoft\\Crypto', 'C:\\ProgramData\\Microsoft\\Protect',
  'C:\\Program Files\\Windows Defender', 'C:\\Users\\me\\AppData\\Local\\Microsoft\\Windows\\SystemCertificates',
]) blocked(p);

// Traversal, dot segments, repeated separators and trailing dots/spaces.
for (const p of [
  'C:\\Windows\\System32\\..\\System32\\drivers',
  'C:\\Windows\\..\\Windows\\System32',
  'C:\\Windows\\\\System32\\\\.\\drivers',
  'C:\\Windows. \\System32', 'C:\\Windows\\System32. ',
]) blocked(p);

// Normal paths are not blocked.
for (const p of [
  'C:\\Users\\me\\Documents\\news-site\\index.html', 'C:\\Projects\\Windows\\readme.md',
  'D:\\Work\\System32-notes.txt', 'C:\\Program Files\\Atlantis\\Atlantis.exe',
  'C:\\Users\\me\\AppData\\Roaming\\Atlantis\\data', 'C:\\Windows_backup\\notes.txt',
  'relative-file.txt',
]) allowed(p);

// Case, slash and short-name aliases.
for (const p of [
  'c:\\wInDoWs\\sYsTeM32', 'C:/WINDOWS/SYSTEM32', 'C:\\WIND~1\\SYSTEM32',
  'C:\\WINDOW~1\\System32', 'C:\\SYSTEM32', 'C:\\PROGRA~1\\WINDOWSAPPS',
  'C:\\PROGRA~2\\WindowsApps',
]) blocked(p);

// Environment expansion (known values) and ambiguous spellings.
blocked('C:\\Windows\\System32');
for (const p of [
  '%SystemRoot%\\System32', '%windir%\\System32\\cmd.exe', '%SystemDrive%\\Windows',
  '$env:SystemRoot\\System32', '$env:windir\\System32', '%ProgramFiles%\\WindowsApps',
  '%ProgramData%\\Microsoft\\Windows', 'C:\\PROGRA~9\\WindowsApps',
  'C:\\Windows\\System32\\kernel32.dll:stream', 'C:\\Windows\\System32\\:hidden',
  '\\\\?\\C:\\Windows\\System32', '\\\\.\\C:\\Windows\\System32', '\\Device\\HarddiskVolume1\\Windows',
  '\\\\server\\share\\Windows\\System32', 'C:Windows\\System32',
]) {
  assert.ok(pp.protectedReason(p), `expected blocked: ${p}`);
}

// Unknown environment variables in a path are ambiguous, not guessed.
assert.match(pp.protectedReason('%UNKNOWN_VAR%\\System32'), /cannot be resolved/);
// Environment override: a user-profile env value pointing at a normal folder is not protected by itself.
assert.strictEqual(pp.protectedReason('%CUSTOM%\\file.txt', { env: { CUSTOM: 'C:\\Projects' } }), null);

// assertNotProtected throws EACCES.
assert.throws(() => pp.assertNotProtected('C:\\Windows\\System32'), (e) => e.code === 'EACCES' && /protected Windows/.test(e.message));
assert.strictEqual(pp.assertNotProtected('C:\\Projects\\site\\index.html'), true);

// Shell command scanner catches spelling variants, env refs, device paths and relative tokens.
for (const command of [
  'del C:\\Windows\\System32\\cmd.exe', 'Remove-Item -Recurse C:/WINDOWS/SYSTEM32',
  'Remove-Item "%SystemRoot%\\System32\\drivers" -Recurse', 'cat $env:windir\\System32\\drivers\\etc\\hosts',
  'cmd /c "rd /s /q C:\\Windows\\System32"', 'copy C:\\Windows\\System32\\cmd.exe .',
  'echo hi > \\\\?\\C:\\Windows\\System32\\x.txt', 'Remove-Item C:\\PROGRA~1\\WindowsApps -Recurse',
  'cd \\Windows\\System32', 'Set-Location C:\\Windows', 'del .\\Windows\\System32\\x',
  'takeown /f C:\\Windows\\System32 /r', 'icacls C:\\Windows /grant Everyone:F',
]) {
  const reason = pp.commandMentionsProtected(command);
  assert.ok(reason, `expected command blocked: ${command}`);
}
for (const command of [
  'git status', 'node scripts/build.js', 'python app.py --out dist/index.html',
  'echo hello > notes.txt', 'npm test', 'copy C:\\Projects\\site\\index.html C:\\Projects\\site\\copy.html',
]) {
  assert.strictEqual(pp.commandMentionsProtected(command), null, `expected command allowed: ${command}`);
}

// shell.refusalFor blocks before a process is spawned (blockedReason is part of refusalFor).
for (const command of [
  'Remove-Item C:\\Windows\\System32 -Recurse -Force',
  'powershell -Command "icacls C:\\Windows /grant Everyone:F"',
  'cmd /c takeown /f C:\\Windows\\System32 /r',
  'reg add HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion /v x /d y',
  'schtasks /create /tn x /tr calc.exe /ru SYSTEM',
  'Start-Process powershell -Verb RunAs',
]) {
  assert.ok(shell.blockedReason(command), `expected shell blockedReason: ${command}`);
  const refusal = shell.refusalFor({ command, cwd: os.tmpdir(), enabled: true, approved: true, folders: [] }, 'win32');
  assert.match(String(refusal), /Atlantis does not run commands|protected Windows/i, `expected refusal: ${command}`);
}
assert.ok(shell.tooBroadRoot('C:\\Windows', 'win32'));
assert.ok(shell.tooBroadRoot('D:\\Windows\\', 'win32'));
assert.ok(shell.tooBroadRoot('C:\\Windows\\System32', 'win32'));

// PowerShell helper inputs: protected path refuses before spawn is called.
let spawned = 0;
const { EventEmitter } = require('node:events');
const fakeSpawn = () => {
  spawned += 1;
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => {};
  process.nextTick(() => child.emit('close', 0));
  return child;
};
const savedPlatform = process.platform;
Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
(async () => {
  try {
    const result = await runps.runPs('Write-Output ok', { path: 'C:\\Windows\\System32\\drivers' }, { spawnFn: fakeSpawn });
    assert.strictEqual(result.code, -1);
    assert.match(result.err, /protected Windows system area/i);
    assert.strictEqual(spawned, 0, 'no PowerShell process starts for a protected path input');
    const ok = await runps.runPs('Write-Output ok', { path: 'C:\\Projects\\site' }, { spawnFn: fakeSpawn });
    assert.strictEqual(ok.code, 0);
    assert.strictEqual(spawned, 1, 'normal input reaches spawn');
    assert.ok(pp.findProtectedInValue({ nested: [{ dest: 'C:\\Windows\\System32' }] }));
    assert.strictEqual(pp.findProtectedInValue({ nested: [{ dest: 'C:\\Projects\\site' }] }), null);

    // Disk layer: directories that look protected are refused without changing the file system.
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-protected-'));
    diskfs.init(temp);
    assert.throws(() => diskfs.real('/C:/Windows/System32'), /protected Windows/i);
    assert.throws(() => diskfs.real('/C:/Windows/System32/cmd.exe'), /protected Windows/i);
    const protectedDir = path.join(temp, 'fake-drive', 'Windows', 'System32');
    fs.mkdirSync(protectedDir, { recursive: true });
    assert.throws(() => diskfs.allow(protectedDir), /protected Windows|not allowed/i);
    assert.throws(() => diskfs.allowFolder(protectedDir), /protected Windows|not allowed/i);
    fs.writeFileSync(path.join(temp, 'safe.txt'), 'safe');
    assert.strictEqual(diskfs.real('/safe.txt').endsWith('safe.txt'), true);
    fs.rmSync(temp, { recursive: true, force: true });

    // shell.refusalFor on Windows with a protected cwd is refused before launch.
    const refusal = shell.refusalFor({ command: 'echo hi', cwd: 'C:\\Windows\\System32', enabled: true, approved: true, folders: [] }, 'win32');
    assert.ok(refusal, 'protected cwd is refused on Windows');
    console.log('protected-paths-test passed');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    Object.defineProperty(process, 'platform', { value: savedPlatform, configurable: true });
  }
})();
