import { RESEARCH_NOTEBOOK_TEMPLATE } from '../../src/services/researchNotebook';
import { appendNotebookEvidence,appendNotebookNote,notebookSourcePreview } from '../../src/services/notebookEntries';
const evidence={docId:3,name:'Lease agreement',locator:'Page 4',quote:'Rent is $500 per month.',finding:'Monthly rent is $500.',status:'supported by user review' as const};
it('adds a citation and source once, preserving other notebook sections',()=>{
 const text=appendNotebookEvidence(RESEARCH_NOTEBOOK_TEMPLATE,evidence,evidence.quote);
 expect(text).toContain('Source ID: Document 3');
 expect(text).toContain('Page 4');
 expect(text).toContain('Rent is $500 per month.');
 const next=appendNotebookEvidence(text,{...evidence,finding:'Another finding'},evidence.quote);
 expect(next.match(/Source ID: Document 3/g)).toHaveLength(1);
 expect(next.indexOf('Another finding')).toBeLessThan(next.indexOf('## Calculations'));
 const noted=appendNotebookNote(next,'question','Verify the renewal date.');
 expect(noted.indexOf('Verify the renewal date.')).toBeLessThan(noted.indexOf('## Conclusions'));
 expect(noted).toContain('## Revision log');
});
it('does not accept fabricated evidence or write into an absent section',()=>{
 expect(()=>appendNotebookEvidence(RESEARCH_NOTEBOOK_TEMPLATE,evidence,'Rent is $600')).toThrow(/exact quote/);
 expect(()=>appendNotebookNote(RESEARCH_NOTEBOOK_TEMPLATE.replace('## Calculations','## Removed'),'calculation','1+1=2')).toThrow(/missing/);
});
it('can search beyond the displayed source excerpt',()=>{
 const text=`${'x'.repeat(9000)}Required evidence`;
 const preview=notebookSourcePreview(text,'required evidence');
 expect(preview.found).toBe(true);
 expect(preview.offset).toBeGreaterThan(0);
 expect(preview.text).toContain('Required evidence');
});
