/**
 * Report figures: every number in a report names the source cells it came from. Before a report is marked done,
 * each figure is recomputed from those cells (one cell is the value, several are summed) and compared with the
 * number shown. Numbers are checked in code, never by a model.
 */

export interface ReportFigure { id: string; label: string; shown: number; refs: string[] }
/** Source cell values keyed by reference, for example "sales.xlsx!B2". */
export type SourceCells = Record<string, number>;
export interface FigureFlag { id: string; reason: 'unlinked' | 'missing-cell' | 'mismatch'; recomputed?: number }

/** Flags every figure that has no link, links to a missing cell, or does not recompute to the shown number. Pure. */
export function checkFigures(figures: ReportFigure[], cells: SourceCells, tolerance = 0.005): FigureFlag[] {
  const flags: FigureFlag[] = [];
  for (const figure of figures) {
    if (!figure.refs.length) { flags.push({ id: figure.id, reason: 'unlinked' }); continue; }
    const missing = figure.refs.some((ref) => !(ref in cells));
    if (missing) { flags.push({ id: figure.id, reason: 'missing-cell' }); continue; }
    const recomputed = figure.refs.reduce((sum, ref) => sum + cells[ref], 0);
    if (Math.abs(recomputed - figure.shown) > tolerance) flags.push({ id: figure.id, reason: 'mismatch', recomputed });
  }
  return flags;
}

/** A report is done only when the recompute check has no flags. */
export function finishReport(figures: ReportFigure[], cells: SourceCells): { done: boolean; flags: FigureFlag[] } {
  const flags = checkFigures(figures, cells);
  return { done: flags.length === 0, flags };
}
