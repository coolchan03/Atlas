import { useArtifacts } from '../../src/artifacts/store';
import { assertPublicPin } from '../../src/pins/privacy';

jest.mock('../../src/pins/privacy',()=>({assertPublicPin:jest.fn(),registerArtifactReader:jest.fn(),livePinScope:()=>({conversations:[{id:'c',projectId:'p'}],projects:[]})}));
it('retains source and versions, rejects private sources, and supports explicit deletion',()=>{
  useArtifacts.setState({artifacts:[]});
  const store=useArtifacts.getState();
  (assertPublicPin as jest.Mock).mockImplementationOnce(()=>{throw new Error('private');});
  expect(()=>store.create({title:'Private',format:'markdown',text:'private',source:{conversationId:'c',messageId:'m'}})).toThrow('private');
  const id=store.create({title:'Draft',format:'markdown',text:'first',source:{conversationId:'c',messageId:'m'}});
  const first=useArtifacts.getState().artifacts[0];
  expect(first.source?.projectId).toBe('p');
  store.save(id,first.revisions[0].id,{title:'Draft 2',text:'second'});
  expect(useArtifacts.getState().artifacts[0].revisions).toHaveLength(2);
  store.remove(id);
  expect(useArtifacts.getState().artifacts).toEqual([]);
});