/** Parse an archive incrementally, retaining decoded records, not a second copy of the archive text.
 * A complete parse (including EOF) is required before callers mutate any stores. */
type Frame={kind:'object';value:Record<string,unknown>;state:'keyOrEnd'|'key'|'colon'|'value'|'comma';key?:string}
 |{kind:'array';value:unknown[];state:'valueOrEnd'|'value'|'comma'};
// The parser is a single grammar state machine; all state transitions must share the same stack.
// eslint-disable-next-line complexity
export async function parseBackupJson(parts:AsyncIterable<string>,maxChars:number):Promise<unknown>{
 const stack:Frame[]=[];let root:unknown,rootSet=false,chars=0,nodes=0;
 let token:'string'|'atom'|null=null,escaped=false,fragments:string[]=[];
 const fail=():never=>{throw new Error('Invalid or incomplete backup JSON. Nothing was changed.');};
 const parent=()=>stack[stack.length-1];
 const put=(value:unknown)=>{
  if(++nodes>2_000_000)throw new Error('Backup contains too many records.');
  const p=parent();
  if(!p){if(rootSet)fail();root=value;rootSet=true;return;}
  if(p.kind==='array'){
   if(p.state!=='value'&&p.state!=='valueOrEnd')fail();
   p.value.push(value);p.state='comma';return;
  }
  if(p.state!=='value'||p.key===undefined)fail();
  const key=p.key!;
  if(Object.prototype.hasOwnProperty.call(p.value,key))fail();
  Object.defineProperty(p.value,key,{value,enumerable:true,writable:true,configurable:true});
  p.key=undefined;p.state='comma';
 };
 const finishToken=()=>{
  const raw=fragments.join('');fragments=[];
  const type=token;token=null;
  let value:unknown;
  try{value=JSON.parse(raw);}catch{return fail();}
  const p=parent();
  if(type==='string'&&p?.kind==='object'&&(p.state==='key'||p.state==='keyOrEnd')){
   if(typeof value!=='string')fail();
   p.key=value as string;p.state='colon';
  }else{
   if(type==='atom'&&!(value===null||typeof value==='number'||typeof value==='boolean'))fail();
   put(value);
  }
 };
 for await(const piece of parts){
  chars+=piece.length;if(chars>maxChars)throw new Error('Decrypted backup exceeds the safe import budget.');
  let i=0;
  while(i<piece.length){
   if(token==='string'){
    const start=i;
    while(i<piece.length){
     const c=piece[i++];
     if(escaped){escaped=false;continue;}
     if(c==='\\'){escaped=true;continue;}
     if(c==='"'){fragments.push(piece.slice(start,i));finishToken();break;}
     if(c.charCodeAt(0)<32)fail();
    }
    if(token==='string'&&i>start)fragments.push(piece.slice(start,i));
    continue;
   }
   if(token==='atom'){
    const start=i;
    while(i<piece.length&&!/[\s,\]}]/.test(piece[i]))i++;
    if(i>start)fragments.push(piece.slice(start,i));
    if(i<piece.length)finishToken();
    continue;
   }
   const c=piece[i++];
   if(/[ \t\r\n]/.test(c))continue;
   const p=parent();
   if(c==='['||c==='{'){
    if(stack.length>=100)throw new Error('Backup JSON is nested too deeply.');
    if(c==='['){const value:unknown[]=[];put(value);stack.push({kind:'array',value,state:'valueOrEnd'});}
    else{const value:Record<string,unknown>={};put(value);stack.push({kind:'object',value,state:'keyOrEnd'});}
   }else if(c==='}'||c===']'){
    if(!p|| (c==='}'?(p.kind!=='object'||(p.state!=='comma'&&p.state!=='keyOrEnd')):(p.kind!=='array'||(p.state!=='comma'&&p.state!=='valueOrEnd'))))fail();
    stack.pop();
   }else if(c===','){
    if(!p||p.state!=='comma')fail();
    if(p!.kind==='array')p!.state='value';else p!.state='key';
   }else if(c===':'){
    if(!p||p.kind!=='object'||p.state!=='colon')fail();
    p!.state='value';
   }else if(c==='"'){token='string';escaped=false;fragments=['"'];}
   else if(/[-0-9tfn]/.test(c)){token='atom';fragments=[c];}
   else fail();
  }
 }
 if(token==='atom')finishToken();
 if(token||stack.length||!rootSet)fail();
 return root;
}
