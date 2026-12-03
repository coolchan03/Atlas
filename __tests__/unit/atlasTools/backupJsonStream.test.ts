import {backupJsonPieces,utf8Bytes} from '../../../src/atlasTools/backupJsonStream';
import {writeBackupPieces,openBackup} from '../../../src/atlasTools/backupParts';
const crypto={encryptPortableBackup:async(s:string)=>`atlasbackup:v1:${JSON.stringify(s)}`,decryptPortableBackup:async(s:string)=>JSON.parse(s.slice('atlasbackup:v1:'.length)) as string};
it('serializes nested values, escapes and emoji exactly across small boundaries',()=>{
 const value={items:{one:`a"b\n${String.fromCodePoint(128512)}\\end`,two:'\u0000\ud800'},files:[{base64:'a'.repeat(500),chunks:[{content:'hi',position:0}]}],x:undefined};
 const pieces=[...backupJsonPieces(value,7)];
 expect(pieces.every(p=>p.length<=7)).toBe(true);
 expect(pieces.join('')).toBe(JSON.stringify(value));
 expect(utf8Bytes(pieces.join(''))).toBe(Buffer.byteLength(JSON.stringify(value)));
});
it('writes small and large encrypted archives in compatible formats',async()=>{
 for(const value of [{one:'small'},{one:`${'x'.repeat(100)}\u{1f600}`}]){
  const pieces=[...backupJsonPieces(value,value.one==='small'?1000:12)];
  let output='';let writes=0;
  await writeBackupPieces(pieces,pieces.length,{crypto,password:'secret',write:async(part,first)=>{expect(first).toBe(writes===0);writes++;output+=part;}});
  expect(writes).toBe(pieces.length);
  expect(await openBackup(output,'secret',crypto)).toBe(JSON.stringify(value));
 }
});
it('propagates write failures and rejects incomplete piece sets',async()=>{
 await expect(writeBackupPieces(['a','b'],2,{write:async(_p,first)=>{if(!first)throw new Error('disk full');}})).rejects.toThrow('disk full');
 await expect(writeBackupPieces(['a'],2,{write:async()=>{}})).rejects.toThrow('changed');
});
