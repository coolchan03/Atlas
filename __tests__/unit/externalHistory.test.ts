import { parseExternalHistory, importedConversations } from '../../src/imports/externalHistory';
const chatgpt=[{id:'abc',title:'Test',create_time:1700000000,current_node:'reply',mapping:{
 root:{parent:null,message:null},
 ask:{parent:'root',message:{author:{role:'user'},content:{content_type:'text',parts:['Question']}}},
 reply:{parent:'ask',message:{author:{role:'assistant'},content:{content_type:'multimodal_text',parts:['Answer',{asset_pointer:'not imported'}]},tool_calls:[{name:'danger'}]}},
 abandoned:{parent:'ask',message:{author:{role:'assistant'},content:{content_type:'text',parts:['Wrong branch']}}}
}}];
it('imports only the active ChatGPT branch and visible text, without actions',()=>{
 const result=parseExternalHistory(JSON.stringify(chatgpt),'chatgpt');
 expect(result.chats[0].turns.map(t=>t.content)).toEqual(['Question','Answer']);
 expect(result.omittedBlocks).toBe(1);
 const selected=new Set([result.chats[0].key]);
 const chats=importedConversations(result,{selected,existingIds:new Set(),modelId:'local'});
 expect(chats[0]).toMatchObject({modelId:'local',importOrigin:'chatgpt',enabledTools:[]});
 expect(chats[0].messages[1].toolCalls).toBeUndefined();
 expect(importedConversations(result,{selected,existingIds:new Set([chats[0].id]),modelId:'local'})).toEqual([]);
 expect(importedConversations(result,{selected:new Set(),existingIds:new Set(),modelId:'local'})).toEqual([]);
});
it('ignores hidden Claude blocks, not the visible structured text',()=>{
 const result=parseExternalHistory(JSON.stringify([{uuid:'c',name:'Claude',chat_messages:[{sender:'human',text:'Question'},{sender:'assistant',text:'bad placeholder',content:[{type:'thinking',text:'hidden'},{type:'text',text:'Answer'}]}]}]),'claude');
 expect(result.chats[0].turns.map(t=>t.content)).toEqual(['Question','Answer']);
 expect(result.omittedBlocks).toBe(1);
});
it('imports explicit Gemini prompt records and strips active HTML',()=>{
 const result=parseExternalHistory(JSON.stringify([{header:'Gemini Apps',title:'Prompted question',time:'2026-11-01T00:00:00Z',safeHtmlItem:[{html:'<p>Answer</p><script>secret()</script><img src="https://example.org">'}]},{header:'Search',title:'Prompted unrelated'}]),'gemini');
 expect(result.chats[0].turns.map(t=>t.content)).toEqual(['question','Answer']);
 expect(result.skipped).toBe(1);
});
it('rejects unsupported exports and cyclic branch references',()=>{
 expect(()=>parseExternalHistory(JSON.stringify([{name:'account',email:'private'}]),'chatgpt')).toThrow(/No supported/);
 expect(()=>parseExternalHistory(JSON.stringify([{current_node:'a',mapping:{a:{parent:'a'}}}]),'chatgpt')).toThrow(/cyclic/);
});
