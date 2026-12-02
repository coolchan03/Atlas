import { matchExtraction,extractionCsv } from '../../src/workflows/extraction';
import { reviewExtraction } from '../../src/workflows/extractionReview';
import { cleanPhotoTranscription } from '../../src/workflows/photoText';
const source='Total: $5\nVendor: Shop\n---\nTotal: $99';
const input={source,columns:'Total,Vendor',rows:[{record:1,cells:matchExtraction([],source,['Total','Vendor'])},{record:2,cells:matchExtraction([],'Total: $99',['Total','Vendor'])}]};
it('allows an exact correction to one record, not a value from a different record or an invented quote',()=>{
 const rows=reviewExtraction(input,{record:1,field:'Vendor',value:'Shop',quote:'Vendor: Shop'});
 expect(rows[0].cells[1]).toMatchObject({value:'Shop',status:'user-corrected'});
 expect(input.rows[0].cells[1].status).toBe('missing');
 expect(()=>reviewExtraction(input,{record:1,field:'Total',value:'$99',quote:'Total: $99'})).toThrow(/exact/);
 expect(()=>reviewExtraction(input,{record:1,field:'Fake',value:'Shop',quote:'Vendor: Shop'})).toThrow(/current/);
 const omitted=reviewExtraction({...input,rows},{record:1,field:'Vendor',omit:true});
 expect(omitted[0].cells[1]).toMatchObject({status:'omitted-by-user',value:'',quote:''});
 expect(extractionCsv(['Total','Vendor'],omitted)).not.toContain('Shop');
});
it('rejects incomplete or overlarge image transcriptions rather than silently cutting data',()=>{
 expect(cleanPhotoTranscription('<think>reason</think>\nTotal: $5')).toBe('Total: $5');
 expect(()=>cleanPhotoTranscription('x'.repeat(1601))).toThrow(/1,600/);
 expect(()=>cleanPhotoTranscription('first\n---\nsecond')).toThrow(/separator/);
});
