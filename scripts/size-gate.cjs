#!/usr/bin/env node
// Checks the release APK size against config/size-budgets.json. Usage: node scripts/size-gate.cjs <apk-bytes> <budgets.json>
// The size is always printed. A budget of null records the size only; a number makes a larger APK fail the build.
const fs = require('fs');

function gate(bytes, budget) {
  const mb = bytes / (1024 * 1024);
  const line = `APK size: ${mb.toFixed(1)} MB`;
  if (budget.apkMaxMB === null || budget.apkMaxMB === undefined) return { ok: true, message: `${line} (recorded; no budget set)` };
  if (mb > budget.apkMaxMB) return { ok: false, message: `${line} is over the ${budget.apkMaxMB} MB budget` };
  return { ok: true, message: `${line} (budget ${budget.apkMaxMB} MB)` };
}

if (require.main === module) {
  const [bytesArg, budgetPath] = process.argv.slice(2);
  const bytes = Number(bytesArg);
  if (!Number.isFinite(bytes) || bytes <= 0) { console.error('The APK size is not a number above zero.'); process.exit(1); }
  const budget = JSON.parse(fs.readFileSync(budgetPath, 'utf8'));
  const result = gate(bytes, budget);
  console.log(result.message);
  if (!result.ok) process.exit(1);
}

module.exports = { gate };
