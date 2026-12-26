/**
 * Plain-text export of a manual model comparison report. No secrets, no file paths; safe to copy into notes
 * or send to support. Pure.
 */
import { describeMemory, formatDuration, formatGb, formatSpeed, formatBytes } from './metrics';
import { DEVICE_ONLY_NOTE } from './verdict';
import type { CheckVerdict, ComparisonReport, FixtureResult, ModelCompareSummary } from './types';

const ANSWER_EXCERPT_CHARS = 240;

function clip(text: string, max = ANSWER_EXCERPT_CHARS): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '(no text)';
  return clean.length > max ? `${clean.slice(0, max)}...` : clean;
}

function checkLine(check: CheckVerdict): string {
  const label = check.status === 'pass' ? 'PASS' : check.status === 'fail' ? 'FAIL' : check.status === 'error' ? 'ERROR' : 'MANUAL';
  return check.reason ? `${label}: ${check.reason}` : label;
}

function resultLines(result: FixtureResult): string[] {
  const speed = formatSpeed(result.tokensPerSecond, result.speedEstimated);
  const head = `  - ${result.fixtureTitle}: ${checkLine(result.check)} | ${formatDuration(result.wallMs)} | ${speed}`;
  const lines = [head, `    Reply: ${clip(result.text)}`];
  if (result.error) lines.push(`    Error (${result.errorCode ?? 'failed'}): ${result.error}`);
  return lines;
}

function modelLines(summary: ModelCompareSummary): string[] {
  const m = summary.model;
  const lines = [
    `${m.name} (${m.fileName})`,
    `  Quantization: ${m.quantization || 'unknown'}; engine: ${m.engine || 'unknown'}; file size: ${formatBytes(m.fileSizeBytes)}`,
    `  Verdict: ${summary.verdict.label}`,
    ...summary.verdict.reasons.map((reason) => `    - ${reason}`),
    `  Load time: ${summary.loadMs == null ? 'not measured' : formatDuration(summary.loadMs)}; backend: ${summary.backend ?? 'not reported'}`,
    `  Memory: ${describeMemory(summary)}`,
    `  Speed: ${formatSpeed(summary.averageTokensPerSecond, summary.speedEstimated)}; fixtures run: ${summary.results.length}`,
    `  Checks: ${summary.passed} passed, ${summary.failed} failed, ${summary.manual} manual, ${summary.errors} errors`,
  ];
  if (summary.error) lines.push(`  Error (${summary.errorCode ?? 'failed'}): ${summary.error}`);
  for (const result of summary.results) lines.push(...resultLines(result));
  return lines;
}

/** Full report as text for the copy button and for saved notes. Pure. */
export function formatComparisonReport(report: ComparisonReport): string {
  const device = report.device.totalRamGB
    ? `${report.device.platform}, about ${formatGb(report.device.totalRamGB)} RAM`
    : `${report.device.platform}, RAM unknown`;
  const lines = [
    'Manual model comparison report',
    `When: ${report.createdAt}`,
    `Device: ${device}`,
    `Fixtures: ${report.fixtures.map((fixture) => fixture.title).join('; ')}`,
    ...(report.cancelled ? ['Status: STOPPED before all fixtures finished. Partial results only.'] : []),
    '',
    'Model A',
    ...modelLines(report.models[0]),
    '',
    'Model B',
    ...modelLines(report.models[1]),
    '',
    `Note: ${DEVICE_ONLY_NOTE}`,
    'Manual check only. This report does not select a model, route requests or change any chat settings.',
  ];
  return lines.join('\n');
}
