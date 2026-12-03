import {parseBackupJson} from '../../../src/atlasTools/backupJsonReader';
import {readSealedBackupJson} from '../../../src/atlasTools/backupFileStream';
import {writeBackupPieces} from '../../../src/atlasTools/backupParts';
import {backupJsonPieces} from '../../../src/atlasTools/backupJsonStream';
async function* slices(text:string,n:number){for(let i=0;i<text.length;i+=n)yield text.slice(i,i+n);}
const crypto={
 encryptPortableBackup:async(text:string,password:string)=>`atlasbackup:v1:${Buffer.from(JSON.stringify({text,password}),'utf8').toString('base64')}`,
 decryptPortableBackup:async(sealed:string,password:string)=>{const value=JSON.parse(Buffer.from(sealed.slice(15),'base64').toString('utf8'));if(value.password!==password)throw Error('Wrong password');return value.text as string;},
};
describe('incremental backup restoration',()=>{
 it('matches JSON.parse even at single-character boundaries, with escaped strings and unicode',async()=>{
  const raw=String.raw`{"format":"OffGridAtlasBackup","items":{"x":"\\\"\\u1234😀","__proto__":"safe"},"data":[true,false,null,-1.25e2,{},[]]}`;
  for(const width of [1,2,3,7,64])expect(await parseBackupJson(slices(raw,width),raw.length)).toEqual(JSON.parse(raw));
 });
 it('rejects invalid or ambiguous JSON',async()=>{for(const raw of ['{"x":1,}','[1,]','{"x":1 "y":2}','{"x":1,"x":2}','{"x":"unfinished','{"x":[1,2}','{} []','[tru]','[01]'])await expect(parseBackupJson(slices(raw,2),1000)).rejects.toThrow();});
 it('checks byte reads, authentication, order and end of file before returning a parsed archive',async()=>{
  const original={format:'OffGridAtlasBackup',version:2,items:{notes:'a😀b\\c'.repeat(50000)}};
  const parts=[...backupJsonPieces(original,50000)];let sealed='';
  await writeBackupPieces(parts,parts.length,{password:'long-password',crypto,write:async(piece)=>{sealed+=piece;}});
  const restore=(raw:string,password='long-password',bytes=raw.length)=>readSealedBackupJson({read:async(offset,length)=>raw.slice(offset,offset+length),bytes},{password,crypto},2_000_000);
  expect(await restore(sealed)).toEqual(original);
  const lines=sealed.slice(15).split('\n');
  await expect(restore(`atlasbackup:v2:${lines.slice(0,-1).join('\n')}`)).rejects.toThrow('part is missing or out of order');
  await expect(restore(`atlasbackup:v2:${lines.reverse().join('\n')}`)).rejects.toThrow('part is missing or out of order');
  await expect(restore(sealed,'wrong')).rejects.toThrow('Wrong password');
  await expect(restore(sealed,'long-password',sealed.length+1)).rejects.toThrow();
 });
 it('enforces a decoded size budget',async()=>{await expect(parseBackupJson(slices('["hello"]',2),4)).rejects.toThrow('budget');});
});
