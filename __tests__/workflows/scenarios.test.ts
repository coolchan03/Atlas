import {evaluateScenarios,scenarioComparison,scenarioCsv} from '../../src/workflows/scenarios';
import {advance,approve,newRun} from '../../src/workflows/engine';
describe('deterministic scenario comparison',()=>{
 const text='Base | 100 | 25.00 | 12.50 | 500.00\nGrowth | 150 | 25 | 12.5 | 600';
 it('computes exact cents, profit and break-even',()=>{
  const rows=evaluateScenarios(text);
  expect(rows[0]).toMatchObject({revenue:250000,variable:125000,fixed:50000,profit:75000,breakEven:40});
  expect(rows[1].profit).toBe(127500);
  expect(scenarioCsv(rows)).toContain('750.00,40');
 });
 it('rejects ambiguous inputs and handles negative contribution',()=>{
  expect(()=>evaluateScenarios('X | 1 | 0.001 | 2 | 0\nY | 1 | 2 | 1 | 0')).toThrow();
  expect(evaluateScenarios('X | 1 | 1 | 2 | 0\nY | 0 | 1 | 1 | 100')[0]).toMatchObject({profit:-100,breakEven:null});
 });
 it('requires review and never calls a model',async()=>{
  const ask=jest.fn();
  const first=await advance(scenarioComparison,newRun(scenarioComparison,'x',scenarioComparison.input.make(text,{})),{ask});
  expect(first.status).toBe('waiting');
  expect(first.ctx.csv).toBeUndefined();
  const done=await approve(scenarioComparison,first,{ask});
  expect(done.status).toBe('done');
  expect(done.ctx.csv).toContain('Break-even units');
  expect(ask).not.toHaveBeenCalled();
 });
});
