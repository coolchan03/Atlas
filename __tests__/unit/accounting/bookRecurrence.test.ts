import {recurringDates,recurringInputs} from '../../../src/accounting/bookRecurrence';
describe('reviewable recurring postings',()=>{
 it('clamps each occurrence independently, including leap years',()=>{
  expect(recurringDates('2024-01-31','monthly',4)).toEqual(['2024-01-31','2024-02-29','2024-03-31','2024-04-30']);
  expect(recurringDates('2024-02-29','yearly',3)).toEqual(['2024-02-29','2025-02-28','2026-02-28']);
  expect(recurringDates('2026-12-30','weekly',2)).toEqual(['2026-12-30','2027-01-06']);
 });
 it('rejects invalid dates or occurrence counts',()=>{
  expect(()=>recurringDates('2026-02-30','monthly',1)).toThrow();
  expect(()=>recurringDates('2026-01-01','monthly',101)).toThrow();
 });
 it('creates independently reviewed copies of the splits',()=>{
  const input={date:'2026-01-31',description:'Rent',currency:'CURRENCY:USD',splits:[{accountId:'rent',amount:'100',memo:''},{accountId:'bank',amount:'-100',memo:''}]};
  const result=recurringInputs(input,'quarterly',2);
  expect(result[1].date).toBe('2026-04-30');expect(result[0].splits).toEqual(input.splits);
  expect(result[0].splits).not.toBe(result[1].splits);
 });
});
