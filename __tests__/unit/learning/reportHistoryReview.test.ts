import {reviewReportHistory,createHistoryReviewSession} from '../../../src/learning/reportHistoryReview';
const row=(id:string,text:string,status='pass')=>({id,q:'Tax deduction',text,at:1000,status});
const read=(rows:ReturnType<typeof row>[])=>({count:()=>rows.length,page:(n:number,o:number)=>rows.slice(o,o+n)});
it('finds conflicting reports beyond the newest screen page and ignores citation numbering and different years',async()=>{
 const filler=Array.from({length:40},(_,i)=>row(`f${i}`,'ANSWER: Photosynthesis produces oxygen from carbon dioxide and water.'));
 const rows=[row('new','ANSWER: The standard deduction for a single filer in 2024 is 14600 dollars. [1]'),...filler,
 row('old','ANSWER: The standard deduction for a single filer in 2024 is 13850 dollars. [3]'),
 row('year','ANSWER: The standard deduction for a single filer in 2023 is 13850 dollars. [2]'),
 row('failed','ANSWER: The standard deduction for a single filer in 2024 is 100 dollars. [1]','fail')];
 const result=await reviewReportHistory(read(rows),{yieldControl:async()=>{}});
 expect(result.reports).toBe(44);
 expect(result.conflicts).toHaveLength(1);
 expect(result.conflicts[0]).toMatchObject({a:{reportId:'new'},b:{reportId:'old'}});
});
it('reports a bounded or cancelled scan without suggesting all history was checked',async()=>{
 const rows=Array.from({length:30},(_,i)=>row(`r${i}`,'ANSWER: Water freezes at zero degrees Celsius under normal conditions.'));
 const limited=await reviewReportHistory(read(rows),{maxReports:2,yieldControl:async()=>{}});
 expect(limited).toMatchObject({reports:2,limited:true});
 const stopped=await reviewReportHistory(read(rows),{stop:()=>true});
 expect(stopped).toMatchObject({reports:0,stopped:true});
});

it('continues across report batches and compares with claims from an earlier batch',async()=>{
 const rows=[row('a','The standard deduction for a single filer in 2024 is 14600 dollars.'),row('b','The standard deduction for a single filer in 2024 is 13850 dollars.')];
 const session=createHistoryReviewSession(read(rows));
 expect(await session.run({maxReports:1})).toMatchObject({reports:1,more:true});
 const final=await session.run();
 expect(final).toMatchObject({reports:2,more:false,limited:false});
 expect(final.conflicts).toHaveLength(1);
});
it('resumes exactly after an interruption and rejects a changed archive',async()=>{
 const rows=Array.from({length:30},(_,i)=>row(`r${i}`,'Water freezes at zero degrees Celsius under normal conditions.'));
 const session=createHistoryReviewSession(read(rows));
 let stop=false;
 const paused=await session.run({stop:()=>stop,yieldControl:async()=>{stop=true;}});
 expect(paused).toMatchObject({reports:25,stopped:true,more:true});
 expect(await session.run()).toMatchObject({reports:30,stopped:false,more:false});
 const next=createHistoryReviewSession(read(rows));
 await next.run({maxReports:1});rows[0]={...rows[0],text:'A different archived statement.'};
 await expect(next.run()).rejects.toThrow('archive changed');
});

it('restores a saved review without redoing its comparisons and validates every processed report',async()=>{
 const rows=[row('a','The standard deduction for a single filer in 2024 is 14600 dollars.'),row('b','The standard deduction for a single filer in 2024 is 13850 dollars.'),row('c','A normal lease contains specified periodic rental payments.')];
 const before=createHistoryReviewSession(read(rows));
 await before.run({maxReports:2,yieldControl:async()=>{}});
 const saved=JSON.parse(JSON.stringify(before.checkpoint()));
 expect(JSON.stringify(saved)).not.toContain('standard deduction');
 const after=createHistoryReviewSession(read(rows));
 await after.restore(saved,{yieldControl:async()=>{}});
 expect(after.snapshot().conflicts).toEqual(before.snapshot().conflicts);
 expect(after.snapshot().comparisons).toBe(before.snapshot().comparisons);
 expect(await after.run()).toMatchObject({reports:3,more:false});
 rows[0]={...rows[0],text:'The standard deduction for a single filer in 2024 is 100 dollars.'};
 const stale=createHistoryReviewSession(read(rows));
 await expect(stale.restore(saved,{yieldControl:async()=>{}})).rejects.toThrow('archive changed');
});
