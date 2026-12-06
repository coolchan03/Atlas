import {parseBackupJson} from './backupJsonReader';
import type {PortableCrypto} from './backupParts';

const PREFIX='atlasbackup:v2:';
const READ_BYTES=256*1024;
const MAX_LINE=24*1024*1024;
const MAX_PIECE=4*1024*1024;
const damaged=()=>new Error('Damaged encrypted backup: a part is missing or out of order. Nothing was changed.');
/** The sealed format consists entirely of ASCII, so byte offsets are safe even across arbitrary reads. */
async function* sealedLines(read:(offset:number,length:number)=>Promise<string>,bytes:number):AsyncGenerator<string>{
 let fragments:string[]=[],length=0;
 for(let offset=PREFIX.length;offset<bytes;){
  const count=Math.min(READ_BYTES,bytes-offset);
  const chunk=await read(offset,count);
  if(chunk.length!==count||/[^\x20-\x7e\n]/.test(chunk))throw damaged();
  offset+=count;
  let start=0;
  while(start<chunk.length){
   const end=chunk.indexOf('\n',start),stop=end<0?chunk.length:end;
   const piece=chunk.slice(start,stop);
   length+=piece.length;if(length>MAX_LINE)throw new Error('Encrypted backup part is too large.');
   if(piece)fragments.push(piece);
   if(end<0)break;
   if(!length)throw damaged();
   yield fragments.join('');fragments=[];length=0;start=end+1;
  }
 }
 if(length)yield fragments.join('');
}
export async function readSealedBackupJson(source:{read:(offset:number,length:number)=>Promise<string>;bytes:number},credentials:{password:string;crypto:PortableCrypto},maxChars:number):Promise<unknown>{
 const {read,bytes}=source,{password,crypto}=credentials;
 if(!Number.isSafeInteger(bytes)||bytes<=PREFIX.length||await read(0,PREFIX.length)!==PREFIX)throw damaged();
 async function* decrypted(){
  let i=0,total=0;
  for await(const line of sealedLines(read,bytes)){
   if(!line.startsWith('atlasbackup:v1:'))throw damaged();
   const plain=await crypto.decryptPortableBackup(line,password);
   const head=/^(\d+)\/(\d+)\n/.exec(plain);
   if(!head)throw damaged();
   const declared=Number(head[2]);if(!Number.isSafeInteger(declared)||declared<1||declared>10000)throw damaged();
   if(!total)total=declared;
   if(Number(head[1])!==++i||declared!==total||i>total||plain.length-head[0].length>MAX_PIECE)throw damaged();
   yield plain.slice(head[0].length);
  }
  if(!total||i!==total)throw damaged();
 }
 return parseBackupJson(decrypted(),maxChars);
}
