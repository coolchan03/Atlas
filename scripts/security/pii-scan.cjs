#!/usr/bin/env node
'use strict';
// Fails when a tracked text file holds personal or local-machine data.
// Test fixtures use made-up people and LAN addresses on purpose, so __tests__ is only
// checked for the rules that are never legitimate anywhere.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PLACEHOLDER_USERS = '(?:me|user|you|sam|alex|alice|bob|admin|runner|builder|tester|name|yourname|username|<[^>]+>|\\$\\{?\\w+\\}?|%\\w+%)';

const RULES = [
  { id: 'windows-user-path', re: new RegExp(`[A-Za-z]:(?:\\\\{1,4}|/)Users(?:\\\\{1,4}|/)(?!${PLACEHOLDER_USERS}(?![\\w.-]))(?!Public\\b|Shared\\b)[A-Za-z0-9._-]+`, 'i') },
  { id: 'named-drive-folder', re: /\b[D-Z]:\\{1,4}(?:AI Projects|My )[^'"`]*/ },
  { id: 'tailnet-host', re: /\b[a-z0-9-]+\.tail[a-z0-9]+\.ts\.net\b/i },
  { id: 'personal-mailbox', re: /\b(?!(?:you|user|me|name|someone)@)[A-Za-z0-9._%+-]+@(?:icloud|me|hotmail|outlook|yahoo|protonmail|proton)\.(?:com|me)\b/i },
  { id: 'apple-team-id', re: /DEVELOPMENT_TEAM\s*=\s*"?[A-Z0-9]{10}\b|<key>teamID<\/key>\s*<string>[A-Z0-9]{10}/ },
  { id: 'device-address', re: /\badb\s+-s\s+\d{1,3}(?:\.\d{1,3}){3}:\d+/ , testsToo: true },
];

const BINARY = /\.(png|jpe?g|webp|gif|ico|icns|pdf|ttf|otf|woff2?|zip|gz|bin|jar|keystore|mp3|wav|onnx|gguf)$/i;
// The scanner and its test spell out the patterns they look for.
const SELF = /(^|\/)(pii-scan\.cjs|piiScan\.test\.ts)$/;

function scanText(file, text) {
  const isTest = /(^|\/)(__tests__|test)\//.test(file);
  const found = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (const rule of RULES) {
      if (isTest && !rule.testsToo) continue;
      const hit = lines[i].match(rule.re);
      if (hit) found.push({ file, line: i + 1, rule: rule.id, match: hit[0].slice(0, 80) });
    }
  }
  return found;
}

function scanRepo(root) {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 1 << 26 }).toString().split('\0').filter(Boolean);
  const found = [];
  for (const file of files) {
    if (BINARY.test(file) || SELF.test(file)) continue;
    const full = path.join(root, file);
    let stat;
    try { stat = fs.lstatSync(full); } catch (_missing) { continue; }
    if (!stat.isFile()) continue;
    found.push(...scanText(file, fs.readFileSync(full, 'utf8')));
  }
  return found;
}

module.exports = { scanText, scanRepo, RULES };

if (require.main === module) {
  const found = scanRepo(path.resolve(__dirname, '../..'));
  for (const f of found) console.error(`${f.file}:${f.line}  ${f.rule}  ${f.match}`);
  console.log(found.length ? `${found.length} finding(s).` : 'No personal or local-machine data found.');
  process.exit(found.length ? 1 : 0);
}
