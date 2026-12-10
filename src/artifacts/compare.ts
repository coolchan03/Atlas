export type RevisionChange={kind:'added'|'removed';line:string};
export type RevisionComparison={changes:RevisionChange[];added:number;removed:number;exact:boolean;truncated:boolean};
/** Exact bounded LCS for small revisions; a marked replacement region for large ones. */
export function compareRevisions(before:string,after:string):RevisionComparison {
  if(before===after)return {changes:[],added:0,removed:0,exact:true,truncated:false};
  const split=(s:string)=>s.length?s.replace(/\r\n/g,'\n').split('\n'):[];
  const a=split(before),b=split(after);
  let start=0,endA=a.length,endB=b.length;
  while(start<endA&&start<endB&&a[start]===b[start])start++;
  while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}
  const x=a.slice(start,endA),y=b.slice(start,endB);
  const exact=(x.length+1)*(y.length+1)<=250000;
  const changes:RevisionChange[]=[];
  let added=0,removed=0,chars=0;
  const record=(kind:RevisionChange['kind'],line:string)=>{
    if(kind==='added')added++;else removed++;
    if(changes.length<200&&chars+line.length<=24000){changes.push({kind,line});chars+=line.length;}
  };
  if(exact){
    const width=y.length+1;
    const dp=new Uint32Array((x.length+1)*width);
    for(let i=x.length-1;i>=0;i--)for(let j=y.length-1;j>=0;j--)dp[i*width+j]=x[i]===y[j]?1+dp[(i+1)*width+j+1]:Math.max(dp[(i+1)*width+j],dp[i*width+j+1]);
    let i=0,j=0;
    while(i<x.length||j<y.length){
      if(i<x.length&&j<y.length&&x[i]===y[j]){i++;j++;}
      else if(j<y.length&&(i===x.length||dp[i*width+j+1]>dp[(i+1)*width+j]))record('added',y[j++]);
      else record('removed',x[i++]);
    }
  }else{
    x.forEach(line=>record('removed',line));
    y.forEach(line=>record('added',line));
  }
  return {changes,added,removed,exact,truncated:changes.length<added+removed};
}
