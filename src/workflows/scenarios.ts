import { hasControlCharacter } from '../utils/controlCharacters';
import type { Workflow } from './engine';
type Scenario={name:string;units:number;price:number;unitCost:number;fixed:number};
type Outcome=Scenario&{revenue:number;variable:number;profit:number;breakEven:number|null};
function cents(value:string,label:string):number {
  if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(value))throw new Error(`${label} must be a nonnegative amount with no more than two decimal places.`);
  const [whole,part='']=value.split('.');
  return Number(whole)*100+Number(part.padEnd(2,'0'));
}
export function evaluateScenarios(text:string):Outcome[] {
  const lines=text.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
  if(lines.length<2||lines.length>20)throw new Error('Enter 2 to 20 scenarios, one per line.');
  const names=new Set<string>();
  return lines.map((line,i)=>{
    const fields=line.split('|').map(v=>v.trim());
    if(fields.length!==5)throw new Error(`Line ${i+1}: use name | units | price | unit cost | fixed costs.`);
    const [name,qty,priceText,costText,fixedText]=fields;
    if(!name||name.length>80||/^[=+@-]/.test(name)||hasControlCharacter(name)||names.has(name.toLowerCase()))throw new Error(`Line ${i+1}: enter a unique, plain scenario name.`);
    names.add(name.toLowerCase());
    if(!/^\d{1,6}$/.test(qty))throw new Error(`Line ${i+1}: enter whole units between 0 and 999999.`);
    const units=Number(qty),price=cents(priceText,'Price'),unitCost=cents(costText,'Unit cost'),fixed=cents(fixedText,'Fixed costs');
    const revenue=units*price,variable=units*unitCost,profit=revenue-variable-fixed;
    if(![revenue,variable,profit].every(Number.isSafeInteger))throw new Error(`Line ${i+1}: calculation exceeds exact integer range.`);
    return {name,units,price,unitCost,fixed,revenue,variable,profit,breakEven:price>unitCost?Math.ceil(fixed/(price-unitCost)):null};
  });
}
function money(n:number):string {
  const abs=Math.abs(n);
  return `${n<0?'-':''}${Math.floor(abs/100)}.${String(abs%100).padStart(2,'0')}`;
}
export function scenarioCsv(rows:Outcome[]):string {
  return ['Scenario,Units,Unit price,Unit cost,Fixed costs,Revenue,Variable cost,Profit,Break-even units',...rows.map(r=>[`"${r.name.replace(/"/g,'""')}"`,r.units,money(r.price),money(r.unitCost),money(r.fixed),money(r.revenue),money(r.variable),money(r.profit),r.breakEven??'Not attainable'].join(','))].join('\n');
}
export function scenarioSummary(rows:Outcome[]):string {
  return ['All scenarios use your entered assumptions in the same currency and period. No taxes, financing, timing, or probabilities are assumed.',...rows.map(r=>`${r.name}: revenue ${money(r.revenue)}; variable cost ${money(r.variable)}; fixed cost ${money(r.fixed)}; profit ${money(r.profit)}; break-even units ${r.breakEven??'not attainable with positive contribution'}.`)].join('\n\n');
}
type Context={assumptions:string;rows:Outcome[];csv?:string;note?:string};
export const scenarioComparison:Workflow<Context>={
 id:'scenario-comparison',title:'Compare business scenarios',summary:'Calculate revenue, cost, profit and break-even units from explicit assumptions. No AI estimates or financial account access.',
 input:{help:'Enter each scenario on its own line: name | units | unit price | unit cost | fixed costs. All amounts must use the same currency and period. Use decimal amounts without currency symbols or commas. At least two scenarios.',placeholder:'Base | 100 | 25.00 | 12.50 | 500.00\nGrowth | 150 | 25.00 | 12.50 | 600.00',minChars:5,make:assumptions=>({assumptions,rows:[]})},
 steps:[
  {kind:'code',id:'calculate',title:'Calculate scenarios',run:ctx=>({rows:evaluateScenarios(ctx.assumptions)})},
  {kind:'confirm',id:'review',title:'Review assumptions and results',summary:ctx=>scenarioSummary(ctx.rows)},
  {kind:'code',id:'report',title:'Prepare comparison',run:ctx=>({csv:scenarioCsv(ctx.rows),note:scenarioSummary(ctx.rows)})},
 ],
};
