/** Real parser, regression engine, interpretation and export builders working together. */
import { parseDataText } from '../../../src/statistics/parse';
import { runRegression } from '../../../src/statistics/fit';
import { statisticsCsv, statisticsXlsxSheets } from '../../../src/statistics/export';

const CSV = [
  'size,rooms,age,price',
  '1200,2,18,240000',
  '1500,3,12,310000',
  '1800,3,8,355000',
  '2100,4,5,410000',
  '2400,4,3,465000',
  '1700,3,15,330000',
  '2000,3,10,390000',
  '2600,4,2,520000',
  '1400,2,20,275000',
  '1900,,9,372000',
].join('\n');

it('parses pasted data, fits a robust model with holdout and cross-validation, and exports it', () => {
  const parsed = parseDataText(CSV);
  expect(parsed.error).toBeNull();
  const outcome = runRegression(parsed.table!, {
    target: 'price', predictors: ['size', 'rooms', 'age'], missingPolicy: 'mean',
    robust: true, confidence: 0.95, folds: 5, holdoutPercent: 20,
  });
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) return;
  const result = outcome.result;
  expect(result.n).toBe(10);
  expect(result.imputed).toEqual({ rooms: 1 });
  expect(result.rank).toBe(4);
  expect(result.errorType).toBe('HC3');
  expect(result.coefficients).toHaveLength(4);
  expect(result.coefficients.filter((term) => term.aliased)).toHaveLength(0);
  expect(result.rSquared).toBeGreaterThan(0.95);
  expect(result.crossValidation?.predictions).toHaveLength(10);
  expect(result.holdout?.testN).toBe(2);
  expect(result.holdout?.predictions).toHaveLength(2);
  expect(result.warnings.some((line) => /Filled missing predictor values/.test(line))).toBe(true);
  expect(result.interpretation.join(' ')).toContain('HC3');
  expect(result.interpretation.join(' ')).toContain('Holdout check');
  expect(result.charts.actualVsFitted).toHaveLength(10);

  const csv = statisticsCsv(result);
  expect(csv).toContain('price');
  expect(csv).toContain('Holdout RMSE');
  expect(csv).toContain('rooms');
  expect(csv).toContain('Row,size,rooms,age,price,Fitted');
  const sheets = statisticsXlsxSheets(result);
  expect(sheets.find((sheet) => sheet.name === 'Data')?.rows).toHaveLength(11);
  expect(sheets.find((sheet) => sheet.name === 'Summary')?.rows.some((row) => row[0] === 'Error type' && row[1] === 'HC3 robust')).toBe(true);
});

it('returns a clear error for a non-numeric predictor cell and leaves no partial result', () => {
  const parsed = parseDataText('size,price\n1200,240000\nwide,310000\n1800,355000');
  expect(parsed.error).toBeNull();
  const outcome = runRegression(parsed.table!, { target: 'price', predictors: ['size'] });
  expect(outcome).toEqual({ ok: false, error: 'Row 2, column "size": "wide" is not a number.' });
});

it('flags a constant predictor as rank deficient in a real table run', () => {
  const parsed = parseDataText('constant,x,y\n5,1,7\n5,2,10\n5,3,13\n5,4,16\n5,5,19\n5,6,22');
  const outcome = runRegression(parsed.table!, { target: 'y', predictors: ['constant', 'x'], folds: 0 });
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) return;
  expect(outcome.result.coefficients.find((term) => term.name === 'constant')?.aliased).toBe(true);
  expect(outcome.result.warnings.join(' ')).toMatch(/rank deficient/);
  expect(statisticsCsv(outcome.result)).toContain('constant,0,,');
});
