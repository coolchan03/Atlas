import RNFS from 'react-native-fs';
import { workspaceDir } from '../atlasTools/deviceTools';
import { localUniqueId } from '../utils/uniqueId';
import { organizePlan,validWorkspaceName,type WorkspaceFile } from './organizationPlan';

export async function listWorkspaceFiles():Promise<{root:string;files:WorkspaceFile[]}> {
  const root=await workspaceDir();
  const entries=await RNFS.readDir(root);
  return {root,files:entries.filter(e=>e.isFile()&&validWorkspaceName(e.name)&&Number.isSafeInteger(Number(e.size))&&Number(e.size)>=0)
    .map(e=>({name:e.name,size:Number(e.size)})).sort((a,b)=>a.name.localeCompare(b.name))};
}

type CopyResult={name:string;ok:boolean;detail:string};
/** Copy only a confirmed batch of direct workspace files. No source is moved, deleted or modified. */
export async function organizeWorkspaceFiles(root:string,selection:WorkspaceFile[]):Promise<{folder:string;results:CopyResult[]}> {
  const current=await listWorkspaceFiles();
  if(current.root!==root) throw new Error('Workspace location changed. Refresh the file list.');
  const plan=organizePlan(selection);
  if(!plan.length) throw new Error('Select at least one file.');
  if(plan.some(file=>!current.files.some(e=>e.name===file.name&&e.size===file.size))) throw new Error('A selected file changed. Refresh and review the selection.');
  const folder=`${root}/Organized/${localUniqueId('batch')}`;
  if(await RNFS.exists(folder)) throw new Error('Batch folder already exists. Try again.');
  await RNFS.mkdir(folder);
  const results:CopyResult[]=[];
  for(const file of plan) {
    const source=`${root}/${file.name}`;
    const target=`${folder}/${file.category}/${file.name}`;
    let owned=false;
    try {
      await RNFS.mkdir(`${folder}/${file.category}`);
      if(await RNFS.exists(target)) throw new Error('Destination already exists.');
      const before=await RNFS.hash(source,'sha256');
      owned=true;
      await RNFS.copyFile(source,target);
      const [copied,after]=await Promise.all([RNFS.hash(target,'sha256'),RNFS.hash(source,'sha256')]);
      if(before!==copied||before!==after||Number((await RNFS.stat(target)).size)!==file.size) throw new Error('Copy verification failed or the source changed.');
      results.push({name:file.name,ok:true,detail:`${file.category}/${file.name}`});
    }catch(error) {
      if(owned) await RNFS.unlink(target).catch(()=>undefined);
      results.push({name:file.name,ok:false,detail:error instanceof Error?error.message:'Copy failed.'});
    }
  }
  return {folder,results};
}
