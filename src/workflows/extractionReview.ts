import { extractionFields, extractionRecords, matchExtraction, type ExtractRecord, type ExtractCell } from './extraction';

export type ExtractionEdit = { record: number; field: string; value: string; quote: string } | { record: number; field: string; omit: true };
export function reviewExtraction(input: { source: string; columns: string; rows: ExtractRecord[] }, edit: ExtractionEdit): ExtractRecord[] {
  const fields = extractionFields(input.columns);
  const records = extractionRecords(input.source);
  if (!Number.isInteger(edit.record) || edit.record < 1 || edit.record > records.length || !fields.includes(edit.field)) throw new Error('Choose a current record and field.');
  const row = input.rows.find(r => r.record === edit.record);
  if (!row || !row.cells.some(c => c.field === edit.field)) throw new Error('The extraction result changed. Reopen the review.');
  let cell: ExtractCell;
  if ('omit' in edit) cell = {field:edit.field,value:'',quote:'',status:'omitted-by-user'};
  else {
    const matched = matchExtraction([{field:edit.field,value:edit.value,quote:edit.quote}],records[edit.record-1],[edit.field])[0];
    if (matched.status !== 'source-matched') throw new Error('Enter the exact value and a verbatim excerpt containing it from this record. Unmatched values cannot be exported.');
    cell = {...matched,status:'user-corrected'};
  }
  return input.rows.map(r=>r.record===edit.record ? {...r,cells:r.cells.map(c=>c.field===edit.field?cell:c)} : r);
}
