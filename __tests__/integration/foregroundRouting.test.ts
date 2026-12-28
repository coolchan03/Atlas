import { maybeRouteForegroundText, isTextRoutingBusy } from '../../src/services/foregroundRouting';
import { useModelRouting } from '../../src/stores/modelRoutingStore';
import { generationSession } from '../../src/services/generationSession';
import type { GenerationDeps, StartGenerationCall } from '../../src/screens/ChatScreen/useChatGenerationActions';

const mockFast = {id:'fast', name:'Fast', filePath:'/fast.gguf', engine:'llama'};
const mockDeep = {id:'deep', name:'Deep', filePath:'/deep.gguf', engine:'llama'};
let mockRemote: string | null = null;
let mockReady = true;
const mockChat = {id:'c',messages:[] as any[]};
const mockSelect = jest.fn((id:string) => { mockState.activeModelId = id; });
const mockState = {activeModelId:'fast',downloadedModels:[mockFast,mockDeep],settings:{},setActiveModelId:mockSelect};
const mockLoad = jest.fn(async (_id:string) => {});
jest.mock('../../src/stores', () => ({
  useAppStore:{getState:()=>mockState},
  useChatStore:{getState:()=>({conversations:[mockChat]})},
  useRemoteServerStore:{getState:()=>({activeRemoteTextModelId:mockRemote})},
}));
jest.mock('../../src/services', () => ({
  activeModelService:{loadTextModel:(id:string)=>mockLoad(id)},
  generationService:{getState:()=>({isGenerating:false})},
  imageGenerationService:{getState:()=>({isGenerating:false})},
}));
jest.mock('../../src/services/engines',()=>({isModelReady:()=>mockReady,activeLocalTextCapabilities:()=>({tools:true})}));
const deps = {activeModelId:'fast',activeModel:mockFast,activeModelInfo:{isRemote:false,modelId:'fast'},settings:{}} as unknown as GenerationDeps;
const call = {targetConversationId:'c',messageText:'Audit these transactions',setDebugInfo:jest.fn()} as StartGenerationCall;
beforeEach(()=>{
  mockState.activeModelId='fast'; mockRemote=null; mockReady=true; mockChat.messages=[];
  mockSelect.mockClear(); mockLoad.mockReset(); mockLoad.mockResolvedValue(undefined);
  useModelRouting.setState({enabled:true,quickModelId:'fast',deepModelId:'deep'});
  generationSession.begin('c');
});
afterEach(()=>generationSession.end());

it('switches the actual selected model only after load and supplies fresh execution dependencies',async()=>{
  const pending=maybeRouteForegroundText(deps,call);
  expect(isTextRoutingBusy()).toBe(true);
  const result=await pending;
  expect(mockLoad).toHaveBeenCalledWith('deep');
  expect(mockSelect).toHaveBeenCalledWith('deep');
  expect(result).toMatchObject({cancelled:false,deps:{activeModelId:'deep',supportsToolCalling:true}});
  expect(isTextRoutingBusy()).toBe(false);
});
it('does not switch after cancellation, remote selection, or a failed load',async()=>{
  mockLoad.mockImplementationOnce(async()=>{ generationSession.end('stopped'); });
  expect(await maybeRouteForegroundText(deps,call)).toEqual({cancelled:true});
  expect(mockSelect).not.toHaveBeenCalled();
  generationSession.begin('c'); mockRemote='remote';
  expect(maybeRouteForegroundText(deps,call)).toBeUndefined();
  mockRemote=null; mockLoad.mockRejectedValueOnce(Error('memory'));
  expect(await maybeRouteForegroundText(deps,call)).toEqual({cancelled:false,deps});
  expect(mockSelect).not.toHaveBeenCalled();
  mockChat.messages=[{attachments:[{type:'image'}]}];
  expect(maybeRouteForegroundText(deps,call)).toBeUndefined();
});
it('cancels the configured model switch when the person selects another model while it loads',async()=>{
  mockLoad.mockImplementationOnce(async()=>{ mockState.activeModelId='manual'; });
  expect(await maybeRouteForegroundText(deps,call)).toEqual({cancelled:true});
  expect(mockSelect).not.toHaveBeenCalled();
  expect(mockState.activeModelId).toBe('manual');
  expect(isTextRoutingBusy()).toBe(false);
});