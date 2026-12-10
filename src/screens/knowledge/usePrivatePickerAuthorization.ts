import {useEffect,useRef} from 'react';
import {useProjectStore} from '../../stores/projectStore';
import {isProtectedProjectUnlocked} from '../../stores/protectionState';
import {relockProjects} from '../../stores/protectedProjectStorage';
import {protectedVault} from '../../stores/protectedProjectVault';
import {IndexStopped} from '../../services/rag/indexControl';

/** A system document picker can background Atlas. Re-authenticate before making any private plaintext copy. */
export function usePrivatePickerAuthorization(projectId:string) {
  const mounted=useRef(true);
  const cancel=useRef<(()=>void)|null>(null);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;cancel.current?.();};
  },[]);
  return async (privateProject:boolean)=>{
    if(!privateProject)return;
    await relockProjects();
    if(!mounted.current)throw new IndexStopped();
    await new Promise<void>((resolve,reject)=>{
      const finish=(error?:Error)=>{
        unsubscribe();cancel.current=null;
        if(error)reject(error);else resolve();
      };
      const check=()=>{
        const project=useProjectStore.getState().getProject(projectId);
        if(!project?.pinVerifier){finish(new Error('Project protection changed while choosing a file.'));return;}
        if(!isProtectedProjectUnlocked(projectId))return;
        finish(protectedVault.isOpen(projectId)?undefined:new Error('The encrypted document vault could not be opened.'));
      };
      const unsubscribe=useProjectStore.subscribe(check);
      cancel.current=()=>finish(new IndexStopped());
      check();
    });
  };
}
