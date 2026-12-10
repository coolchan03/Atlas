/**
 * Reads a report's figures and source cells from plain text, one per line:
 *   Revenue Q3 | 1250 | sales!B2, sales!B3      a figure: label | shown number | source cell refs
 *   sales!B2 = 800                              a source cell and its value
 * Lines that do not read are returned as errors, so nothing is silently dropped. Pure.
 */
import type { ReportFigure, SourceCells } from './figureCheck';

export interface ParsedReport { figures: ReportFigure[]; cells: SourceCells; errors: string[] }

const CELL = /^(.+?)\s*=\s*(-?\d+(?:\.\d+)?)$/;

export function parseReport(text: string): ParsedReport {
  const figures: ReportFigure[] = [];
  const cells: SourceCells = {};
  const errors: string[] = [];
  text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
    const parts = line.split('|').map((p) => p.trim());
    if (parts.length === 3) {
      const shown = Number(parts[1]);
      if (!parts[0] || parts[1] === '' || !Number.isFinite(shown)) { errors.push(`Cannot read figure: ${line}`); return; }
      const refs = parts[2].split(',').map((r) => r.trim()).filter(Boolean);
      figures.push({ id: `fig-${figures.length + 1}`, label: parts[0], shown, refs });
      return;
    }
    const cell = CELL.exec(line);
    if (cell && !line.includes('|')) { cells[cell[1].trim()] = Number(cell[2]); return; }
    errors.push(`Cannot read line: ${line}`);
  });
  return { figures, cells, errors };
}
