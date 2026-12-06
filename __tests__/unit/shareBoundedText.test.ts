import {checkedSharedText} from '../../src/share/boundedText';
import {sharedName} from '../../src/share/sharedFile';
it('never silently imports a partial shared record',()=>{
 expect(checkedSharedText('exact text',10)).toBe('exact text');
 expect(()=>checkedSharedText('x'.repeat(11),10)).toThrow(/limit/);
 expect(()=>checkedSharedText('prefix\n... [Content truncated due to length]',100)).toThrow(/limit/);
 expect(()=>checkedSharedText(' ',100)).toThrow(/No readable/);
});
it('keeps the actual document type for shared spreadsheets and slides',()=>{
 expect(sharedName('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('shared.xlsx');
 expect(sharedName('application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe('shared.pptx');
 expect(sharedName('text/csv')).toBe('shared.csv');
});
