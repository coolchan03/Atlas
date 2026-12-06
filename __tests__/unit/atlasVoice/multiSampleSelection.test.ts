import {selectedVoiceSources} from '../../../src/atlasVoice/multiSampleSelection';
const references=[{id:'a'},{id:'b'},{id:'c'},{id:'mix',sourceIds:['a','b']}];
it('requires two to four distinct original recordings',()=>{
 expect(selectedVoiceSources(['b','a'],references)).toEqual(['b','a']);
 expect(()=>selectedVoiceSources(['a'],references)).toThrow();
 expect(()=>selectedVoiceSources(['a','a'],references)).toThrow();
 expect(()=>selectedVoiceSources(['a','missing'],references)).toThrow();
 expect(()=>selectedVoiceSources(['a','mix'],references)).toThrow();
});
