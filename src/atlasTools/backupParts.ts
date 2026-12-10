/**
 * Password-encrypted backups in slices. The phone's encryption call takes the whole text at once, and that is what capped an encrypted
 * backup at 35 MB (the text, its encrypted copy and the encoded copy all sit in memory together). Here a big backup is cut into slices
 * of a few MB and each slice goes through the same call on its own, so the memory the native side needs stays small however big the
 * backup is. A backup that fits in one slice is still written in the original single-piece format, so older builds can open it.
 * Each slice carries its place ("2/5") inside the encrypted text, so a missing, repeated or swapped slice is found when it is opened.
 */
const SEALED_V1 = 'atlasbackup:v1:';
const SEALED_V2 = 'atlasbackup:v2:';
/** Characters per slice (up to 12 MB of text once written as UTF-8). */
const SLICE_CHARS = 4 * 1024 * 1024;

export interface PortableCrypto {
  encryptPortableBackup(text: string, password: string): Promise<string>;
  decryptPortableBackup(text: string, password: string): Promise<string>;
}

export const isSealedBackup = (text: string): boolean => text.startsWith(SEALED_V1) || text.startsWith(SEALED_V2);

interface BackupSink { write:(text:string,first:boolean)=>Promise<void>; password?:string; crypto?:PortableCrypto }
/** Write each piece immediately. Never accumulate the encrypted or encoded archive in JS memory. */
export async function writeBackupPieces(pieces:Iterable<string>,total:number,sink:BackupSink):Promise<void>{
  if(!Number.isSafeInteger(total)||total<1)throw new Error('Invalid backup piece count.');
  let i=0;
  for(const piece of pieces){
    i++;
    if(i>total||piece.length>SLICE_CHARS)throw new Error('Backup changed while it was prepared.');
    let output=piece;
    if(sink.password){
      if(!sink.crypto)throw new Error('Portable encryption is unavailable.');
      const plain=total===1?piece:`${i}/${total}\n${piece}`;
      const encrypted=await sink.crypto.encryptPortableBackup(plain,sink.password);
      output=total===1?encrypted:(i===1?SEALED_V2:'\n')+encrypted;
    }
    await sink.write(output,i===1);
  }
  if(i!==total)throw new Error('Backup changed while it was prepared.');
}

export async function openBackup(sealed: string, password: string, crypto: PortableCrypto): Promise<string> {
  if (!sealed.startsWith(SEALED_V2)) return crypto.decryptPortableBackup(sealed, password);
  const pieces = sealed.slice(SEALED_V2.length).split('\n').filter((p) => p.length > 0);
  if (pieces.length === 0) throw new Error('Damaged encrypted backup: it has no content.');
  const out: string[] = [];
  for (let i = 0; i < pieces.length; i += 1) {
    const plain = await crypto.decryptPortableBackup(pieces[i], password);
    const head = /^(\d+)\/(\d+)\n/.exec(plain);
    if (!head || Number(head[1]) !== i + 1 || Number(head[2]) !== pieces.length)
      throw new Error('Damaged encrypted backup: a part is missing or out of order. Nothing was changed.');
    out.push(plain.slice(head[0].length));
    pieces[i] = '';
  }
  return out.join('');
}
