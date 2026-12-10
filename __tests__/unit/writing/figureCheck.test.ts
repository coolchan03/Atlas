import { finishReport, type ReportFigure } from '../../../src/writing/figureCheck';

const cells = { 'sales.xlsx!B2': 500, 'sales.xlsx!B3': 1000 };
const figure = (shown: number): ReportFigure => ({ id: 'total', label: 'Total sales', shown, refs: ['sales.xlsx!B2', 'sales.xlsx!B3'] });

describe('report from data', () => {
  it('flags a wrong number and only marks the report done when every number recomputes', () => {
    expect(finishReport([figure(1500)], cells)).toEqual({ done: true, flags: [] });
    expect(finishReport([figure(1600)], cells)).toEqual({
      done: false,
      flags: [{ id: 'total', reason: 'mismatch', recomputed: 1500 }],
    });
  });
});
