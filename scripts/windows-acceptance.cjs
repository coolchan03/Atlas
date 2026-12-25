#!/usr/bin/env node
'use strict';
/**
 * Windows Agent Mode acceptance harness (audit F03). Prints an empty 40-step template or checks a filled receipt.
 *
 * Usage:
 *   node scripts/windows-acceptance.cjs --template [--out receipt.json]
 *   node scripts/windows-acceptance.cjs --check receipt.json [--root evidence-root] [--commit <sha>] [--json]
 *
 * A pass needs all 40 real steps with before/after states, PNG screenshots and logs from the installed Windows app.
 * Exit code 0 means the receipt is complete and every checksum matches; 1 means it is incomplete or invalid.
 */
const fs = require('node:fs');
const path = require('node:path');
const { buildTemplate, validateAcceptance } = require('./lib/windowsAcceptance.cjs');

function usage() {
  return [
    'Usage:',
    '  node scripts/windows-acceptance.cjs --template [--out receipt.json]',
    '  node scripts/windows-acceptance.cjs --check receipt.json [--root evidence-root] [--commit <sha>] [--json]',
    '',
    'The template is empty on purpose. Fill it only from a real run on Windows 11 with two mixed-DPI monitors.',
  ].join('\n');
}

function parseArgs(argv) {
  const args = { template: false, check: '', root: '', commit: '', out: '', json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--template') args.template = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--check' || arg === '--root' || arg === '--commit' || arg === '--out') {
      args[arg.slice(2)] = argv[++i] || '';
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return args;
}

function renderResult(result) {
  if (result.ok) {
    return `PASS: ${result.summary.stepsPassed}/${result.summary.stepsRequired} steps complete and all evidence checks passed.`;
  }
  const lines = [`NOT ACCEPTED: ${result.summary.stepsPassed}/${result.summary.stepsRequired} steps complete; ${result.errors.length} problem(s):`];
  for (const error of result.errors) lines.push(`- ${error}`);
  return lines.join('\n');
}

function main(argv) {
  let args;
  try { args = parseArgs(argv); } catch (error) { console.error(error.message); process.exitCode = 2; return; }
  if (args.help) { console.log(usage()); return; }
  if (args.template) {
    const json = `${JSON.stringify(buildTemplate(), null, 2)}\n`;
    if (args.out) {
      const target = path.resolve(args.out);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, json, 'utf8');
      console.error(`Wrote an empty acceptance template to ${path.relative(process.cwd(), target)}`);
    } else {
      process.stdout.write(json);
    }
    return;
  }
  if (!args.check) { console.error(usage()); process.exitCode = 2; return; }
  const receiptPath = path.resolve(args.check);
  let receipt;
  try {
    receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
  } catch (error) {
    console.error(`Could not read the receipt: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    return;
  }
  const root = args.root ? path.resolve(args.root) : path.dirname(receiptPath);
  const options = { root };
  if (args.commit) options.commit = args.commit;
  const result = validateAcceptance(receipt, options);
  if (args.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else console.log(renderResult(result));
  process.exitCode = result.ok ? 0 : 1;
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { parseArgs, renderResult, main };
