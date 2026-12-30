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

/**
 * Rules for words that are private to the owner (a business or person's name). They cannot be written here, since this file is
 * public, so they come from the PII_DENYLIST environment variable or the gitignored .pii-denylist file, one per line or comma.
 */
function privateRules(root, env = process.env.PII_DENYLIST) {
  let file = '';
  try { file = fs.readFileSync(path.join(root, '.pii-denylist'), 'utf8'); } catch { /* no local list */ }
  return `${env || ''}\n${file}`.split(/[\n,]/).map((t) => t.trim()).filter((t) => t && !t.startsWith('#')).map((term, i) => ({
    id: `private-term-${i + 1}`,
    // "Two Words" also matches TwoWords, two-words and two_words.
    re: new RegExp(term.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s_-]*'), 'i'),
    testsToo: true,
    secret: true,
  }));
}

function scanText(file, text, extra = []) {
  const isTest = /(^|\/)(__tests__|test)\//.test(file);
  const found = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (const rule of [...RULES, ...extra]) {
      if (isTest && !rule.testsToo) continue;
      const hit = lines[i].match(rule.re);
      // A private term is never printed: CI logs are public.
      if (hit) found.push({ file, line: i + 1, rule: rule.id, match: rule.secret ? '(hidden)' : hit[0].slice(0, 80) });
    }
  }
  return found;
}

function scanRepo(root) {
  const extra = privateRules(root);
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 1 << 26 }).toString().split('\0').filter(Boolean);
  const found = [];
  for (const file of files) {
    if (BINARY.test(file) || SELF.test(file)) continue;
    const full = path.join(root, file);
    let stat;
    try { stat = fs.lstatSync(full); } catch (_missing) { continue; }
    if (!stat.isFile()) continue;
    found.push(...scanText(file, fs.readFileSync(full, 'utf8'), extra));
  }
  return found;
}

module.exports = { scanText, scanRepo, privateRules, RULES };

if (require.main === module) {
  const found = scanRepo(path.resolve(__dirname, '../..'));
  for (const f of found) console.error(`${f.file}:${f.line}  ${f.rule}  ${f.match}`);
  console.log(found.length ? `${found.length} finding(s).` : 'No personal or local-machine data found.');
  process.exit(found.length ? 1 : 0);
}
