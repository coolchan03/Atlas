import {bookDate} from './book';
import type {JournalInput} from './bookJournalPlan';
export type Recurrence='weekly'|'monthly'|'quarterly'|'yearly';
/** Generate explicit posting dates, preserving the original day where possible (Jan 31, Feb 28/29, Mar 31). */
export function recurringDates(start:string,frequency:Recurrence,count:number):string[]{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||bookDate(start)!==start||Number(start.slice(0,4))<1900)throw new Error('Enter a valid first posting date.');
 if(!Number.isInteger(count)||count<1||count>100)throw new Error('Enter between one and 100 occurrences.');
 const months={monthly:1,quarterly:3,yearly:12} as const;
 if(frequency!=='weekly'&&!Object.prototype.hasOwnProperty.call(months,frequency))throw new Error('Choose a valid repetition interval.');
 const [year,month,day]=start.split('-').map(Number);
 return Array.from({length:count},(_,i)=>{
  let d:Date;
  if(frequency==='weekly')d=new Date(Date.UTC(year,month-1,day+i*7,12));
  else{
   const target=month-1+i*months[frequency],last=new Date(Date.UTC(year,target+1,0,12)).getUTCDate();
   d=new Date(Date.UTC(year,target,Math.min(day,last),12));
  }
  const date=d.toISOString().slice(0,10);
  if(d.getUTCFullYear()>9999||bookDate(date)!==date)throw new Error('The last posting date exceeds the supported calendar.');
  return date;
 });
}
export function recurringInputs(input:JournalInput,frequency:Recurrence,count:number):JournalInput[]{
 return recurringDates(input.date,frequency,count).map(date=>({...input,date,splits:input.splits.map(s=>({...s}))}));
}
