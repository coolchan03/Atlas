/** Never pass an explicitly truncated import off as the entire source. */
export function checkedSharedText(text:string,max:number):string {
  if(!text.trim())throw new Error('No readable text was found in this source.');
  if(text.length>max || /\[Content truncated due to length\]\s*$/i.test(text))throw new Error(`This source exceeds the ${max.toLocaleString('en-US')}-character limit. Select a smaller section or file; no partial copy was kept.`);
  return text;
}
export const MAX_SHARED_WORKFLOW=19000;
export const MAX_SHARED_TOPIC=6000;
