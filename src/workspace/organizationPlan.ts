import { hasControlCharacter } from '../utils/controlCharacters';
export type WorkspaceFile = { name:string; size:number };
export type OrganizationItem = WorkspaceFile & { category:string };
const categories:Record<string,string> = {
  pdf:'Documents',doc:'Documents',docx:'Documents',txt:'Documents',md:'Documents',rtf:'Documents',odt:'Documents',ppt:'Documents',pptx:'Documents',
  csv:'Data',tsv:'Data',xls:'Data',xlsx:'Data',ods:'Data',json:'Data',xml:'Data',ofx:'Data',qif:'Data',
  jpg:'Images',jpeg:'Images',png:'Images',webp:'Images',gif:'Images',heic:'Images',
  mp3:'Audio',wav:'Audio',m4a:'Audio',ogg:'Audio',flac:'Audio',
  mp4:'Video',mov:'Video',mkv:'Video',webm:'Video',
  js:'Code',ts:'Code',tsx:'Code',py:'Code',java:'Code',html:'Code',css:'Code',sql:'Code',sh:'Code',
  zip:'Archives',gz:'Archives',tar:'Archives',rar:'Archives','7z':'Archives',
};
export function validWorkspaceName(name:string):boolean {
  return name.length>0 && name.length<=240 && name!=='.' && name!=='..' && !name.startsWith('.') && !(hasControlCharacter(name) || /[\\/:\u007f]/.test(name));
}
export function organizePlan(files:WorkspaceFile[]):OrganizationItem[] {
  if(files.length>100) throw new Error('Choose at most 100 files in one batch.');
  const seen=new Set<string>();
  let total=0;
  return files.map(file=>{
    if(!validWorkspaceName(file.name)||!Number.isSafeInteger(file.size)||Math.sign(file.size)===-1) throw new Error('Invalid file in selection.');
    if(seen.has(file.name.toLowerCase())) throw new Error('Duplicate file names in selection.');
    seen.add(file.name.toLowerCase());
    total+=file.size;
    if(total>512*1024*1024) throw new Error('Choose at most 512 MB in one batch.');
    const ext=file.name.includes('.')?file.name.split('.').at(-1)!.toLowerCase():'';
    return {...file,category:Object.prototype.hasOwnProperty.call(categories,ext)?categories[ext]:'Other'};
  });
}
