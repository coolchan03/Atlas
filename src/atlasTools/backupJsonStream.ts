/** Serialize the plain backup data without constructing a second copy of large store strings or attachments. */
const STRING_SLICE=256*1024;
function stringEnd(text:string,from:number,max:number):number{
  const end=Math.min(text.length,from+max);
  if(end===text.length)return end;
  const last=text.charCodeAt(end-1),next=text.charCodeAt(end);
  return last>=0xd800&&last<=0xdbff&&next>=0xdc00&&next<=0xdfff?end-1:end;
}
function* quoted(text:string):Generator<string>{
  yield '"';
  for(let from=0;from<text.length;){
    const end=stringEnd(text,from,STRING_SLICE);
    yield JSON.stringify(text.slice(from,end)).slice(1,-1);
    from=end;
  }
  yield '"';
}
/** Input is an ordinary JSON backup object, not arbitrary JS instances with serialization hooks. */
function* fragments(value:unknown):Generator<string>{
  if(typeof value==='string'){yield* quoted(value);return;}
  if(Array.isArray(value)){
    yield '[';
    for(let i=0;i<value.length;i++){
      if(i)yield ',';
      yield* fragments(value[i]??null);
    }
    yield ']';return;
  }
  if(value!==null&&typeof value==='object'){
    if(Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)throw new Error('Unsupported backup value.');
    yield '{';
    let first=true;
    for(const [key,item] of Object.entries(value)){
      if(item===undefined)continue;
      if(!first)yield ',';
      first=false;
      yield* quoted(key);yield ':';yield* fragments(item);
    }
    yield '}';return;
  }
  const json=JSON.stringify(value);
  if(json===undefined)throw new Error('Unsupported backup value.');
  yield json;
}

/** Coalesce fragments into bounded, surrogate-safe pieces, suitable for both files and the native cipher. */
export function* backupJsonPieces(data:unknown,maxChars=4*1024*1024):Generator<string>{
  if(!Number.isSafeInteger(maxChars)||maxChars<2)throw new Error('Invalid backup piece size.');
  let pending='';
  for(const fragment of fragments(data)){
    let from=0;
    while(from<fragment.length){
      const end=stringEnd(fragment,from,maxChars-pending.length);
      if(end===from){
        if(pending){yield pending;pending='';continue;}
        throw new Error('Invalid backup character boundary.');
      }
      pending+=fragment.slice(from,end);
      from=end;
      if(pending.length===maxChars){yield pending;pending='';}
    }
  }
  if(pending)yield pending;
}
export function utf8Bytes(text:string):number{
  let bytes=0;
  for(const char of text){
    const n=char.codePointAt(0)!;
    bytes+=n<=127?1:n<=2047?2:n<=65535?3:4;
  }
  return bytes;
}
