import { fitOls } from '../../../src/statistics/fit';
import { statisticsCsv, statisticsXlsxSheets } from '../../../src/statistics/export';
import type { DataTable } from '../../../src/statistics/types';

const data: DataTable = {
  columns: ['x', 'y'],
  rows: [['1', '2'], ['2', '4'], ['3', '5'], ['4', '4'], ['5', '5']],
};

describe('statistics export builders', () => {
  it('writes one CSV with summary, coefficients, predictions and chart data', () => {
    const result = fitOls(data, { target: 'y', predictors: ['x'], folds: 0, holdoutPercent: 40 });
    const csv = statisticsCsv(result);
    expect(csv.endsWith('\n')).toBe(true);
    expect(csv).toContain('Summary,Value');
    expect(csv).toContain('R squared,0.6');
    expect(csv).toContain('Coefficients');
    expect(csv).toContain('Term,Estimate,Std Error,CI Lower,CI Upper,t,p,Aliased');
    expect(csv).toContain('(Intercept),2.2,0.938083');
    expect(csv).toContain('x,0.6,0.282843');
    expect(csv).toContain('Predictions');
    expect(csv).toContain('Row,x,y,Fitted,Residual,Leverage,Standardized residual,Cooks distance,Outlier,High leverage');
    expect(csv).toContain('Chart data,X,Y');
    expect(csv).toContain('actual vs fitted,2.8,2');
  });

  it('builds four Excel sheets with values and blank cells for unavailable numbers', () => {
    const collinear: DataTable = {
      columns: ['a', 'b', 'y'],
      rows: [['1', '2', '5'], ['2', '4', '8'], ['3', '6', '11'], ['4', '8', '14'], ['5', '10', '17'], ['6', '12', '20']],
    };
    const result = fitOls(collinear, { target: 'y', predictors: ['a', 'b'], folds: 0 });
    const sheets = statisticsXlsxSheets(result);
    expect(sheets.map((sheet) => sheet.name)).toEqual(['Summary', 'Coefficients', 'Data', 'Charts']);
    expect(sheets[0].rows[0]).toEqual(['Metric', 'Value']);
    expect(sheets[0].rows).toContainEqual(['R squared', 1]);
    const aliasedRow = sheets[1].rows.find((row) => row[0] === 'b');
    expect(aliasedRow?.[7]).toBe('yes');
    expect(aliasedRow?.[2]).toBe('');
    expect(sheets[2].rows[0]).toEqual(['Row', 'a', 'b', 'y', 'Fitted', 'Residual', 'Leverage', 'Standardized residual', 'Cooks distance', 'Outlier', 'High leverage']);
    expect(sheets[2].rows).toHaveLength(result.rows.length + 1);
    expect(sheets[3].rows[0]).toEqual(['Chart', 'X', 'Y']);
    expect(sheets[3].rows.length).toBe(1 + 3 * result.n);
  });
});
