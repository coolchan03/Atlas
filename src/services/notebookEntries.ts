export const NOTEBOOK_SECTIONS = {
  scope:'Research question and scope',
  calculation:'Calculations',
  limitation:'Contradictions and limitations',
  question:'Open questions and next actions',
  conclusion:'Conclusions',
  revision:'Revision log',
} as const;
export type NotebookSection = keyof typeof NOTEBOOK_SECTIONS;
export type FindingStatus = 'supported by user review' | 'uncertain' | 'disputed';
export function isResearchNotebook(text:string):boolean { return /^# Research notebook\s*$/m.test(text); }
const clean = (s:string,max:number,label:string):string => {
  const value=s.trim();
  if (!value || value.length>max || value.includes('\u0000')) throw new Error(`Enter ${label} (1–${max} characters).`);
  return value;
};
function inline(s:string):string { return s.replace(/\\/g,'\\\\').replace(/([*_`|[\]<>#])/g,'\\$1').replace(/[\r\n]+/g,' ').trim(); }
function appendSection(text:string,heading:string,entry:string):string {
  if (!isResearchNotebook(text)) throw new Error('This is not a research notebook.');
  const lines=text.split(/\r?\n/);
  const starts=lines.flatMap((line,i)=>line.trim()===`## ${heading}`?[i]:[]);
  if (starts.length!==1) throw new Error(`The "${heading}" section is missing or duplicated. Restore the heading before adding an entry.`);
  const start=starts[0];
  let end=lines.findIndex((line,i)=>i>start&&/^##\s+/.test(line));
  if(end<0) end=lines.length;
  const before=lines.slice(0,end).join('\n').trimEnd();
  const after=lines.slice(end).join('\n');
  const updated = `${before}\n\n${entry}\n\n${after}`;
  return `${updated.trimEnd()}\n`;
}
export function appendNotebookNote(text:string,section:NotebookSection,note:string):string {
  const heading=NOTEBOOK_SECTIONS[section];
  if(!heading) throw new Error('Choose a notebook section.');
  const value=clean(note,4000,'a note');
  return appendSection(text,heading,`- ${inline(value)}`);
}
export interface NotebookEvidence {
  docId:number; name:string; locator:string; quote:string; finding:string; status:FindingStatus;
}
const statuses:FindingStatus[]=['supported by user review','uncertain','disputed'];
export function appendNotebookEvidence(text:string,evidence:NotebookEvidence,sourceText:string):string {
  if(!Number.isSafeInteger(evidence.docId)||!statuses.includes(evidence.status)) throw new Error('Choose a source document and a review status.');
  const name=clean(evidence.name,300,'the source name');
  const locator=clean(evidence.locator,120,'a page or section locator');
  const quote=clean(evidence.quote,1500,'a verbatim quote');
  const finding=clean(evidence.finding,2000,'a finding');
  if(!sourceText.includes(quote)) throw new Error('The exact quote is not present in this stored source. Select a passage from the document.');
  const sourceId=`Document ${evidence.docId}`;
  const marker=`- Source ID: ${sourceId} — `;
  const withSource=text.split(/\r?\n/).some(line=>line.startsWith(marker)) ? text :
    appendSection(text,'Sources',`${marker}${inline(name)}`);
  const entry=[`- Finding: ${inline(finding)}`,`  - Source: ${sourceId} — ${inline(name)}; ${inline(locator)}`,`  - Status: ${evidence.status}. Quote matched the stored document; this is not independent proof.`,`  - Evidence: ${inline(quote)}`].join('\n');
  return appendSection(withSource,'Findings and evidence',entry);
}
/** Bounded search for evidence; the editor never truncates the text used to verify a quote. */
export function notebookSourcePreview(source:string,query:string):{text:string;offset:number;found:boolean} {
  const q=query.trim().slice(0,200);
  if(!q) return {text:source.slice(0,5000),offset:0,found:true};
  const at=source.toLowerCase().indexOf(q.toLowerCase());
  if(at<0) return {text:'',offset:0,found:false};
  const start=Math.max(0,at-1600);
  return {text:source.slice(start,start+5000),offset:start,found:true};
}
