/** Only distinct original recordings may contribute to a new combined reference. */
export function selectedVoiceSources(ids:readonly string[],references:readonly {id:string;sourceIds?:string[]}[]):string[] {
  const selected=[...new Set(ids)];
  if(selected.length!==ids.length||selected.length<2||selected.length>4||selected.some(id=>!references.some(r=>r.id===id&&!r.sourceIds?.length))) {
    throw new Error('Choose two to four different original recordings from the same speaker.');
  }
  return selected;
}
