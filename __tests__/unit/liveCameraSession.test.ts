import {withCameraFrame,freshCameraFrame} from '../../src/atlasVoice/liveCameraContext';
import type {Message} from '../../src/types';
it('adds only the latest frame to the inference copy, never the saved message',()=>{
 const history:Message[]=[{id:'s',role:'system',content:'System',timestamp:0},{id:'u',role:'user',content:'What is this?',timestamp:1}];
 const next=withCameraFrame(history,{uri:'file:///cache/frame.jpg',ageMs:1200});
 expect(history[1].attachments).toBeUndefined();
 expect(next[1].attachments).toEqual([{id:'live-camera-frame',type:'image',uri:'file:///cache/frame.jpg',mimeType:'image/jpeg'}]);
 expect(next[1].content).toContain('1200 ms');
 expect(next[0]).toBe(history[0]);
});
it('does not attach a snapshot to an assistant or empty conversation',()=>{
 const history:Message[]=[{id:'a',role:'assistant',content:'Answer',timestamp:1}];
 expect(withCameraFrame(history,{uri:'file:///cache/frame.jpg',ageMs:0})).toBe(history);
});

it('refuses stale or invalid frames',()=>{
 const history:Message[]=[{id:'u',role:'user',content:'Question',timestamp:0}];
 for(const ageMs of [-1,4001,NaN,Infinity]) {
   const frame={uri:'file:///cache/frame.jpg',ageMs};
   expect(freshCameraFrame(frame)).toBe(false);
   expect(withCameraFrame(history,frame)).toBe(history);
 }
 expect(freshCameraFrame({uri:'file:///cache/frame.jpg',ageMs:4000})).toBe(true);
});
