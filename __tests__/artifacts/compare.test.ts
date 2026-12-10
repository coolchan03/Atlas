import {compareRevisions} from '../../src/artifacts/compare';
describe('revision comparison',()=>{
 it('preserves unchanged lines and detects internal edits',()=>{
  const d=compareRevisions('start\nold\nsame\nend','start\nnew\nsame\nend');
  expect(d).toEqual({changes:[{kind:'removed',line:'old'},{kind:'added',line:'new'}],added:1,removed:1,exact:true,truncated:false});
 });
 it('bounds expensive diffs and long output',()=>{
  const a=Array.from({length:600},(_,i)=>`a${i}`).join('\n'),b=Array.from({length:600},(_,i)=>`b${i}`).join('\n');
  expect(compareRevisions(a,b)).toMatchObject({added:600,removed:600,exact:false,truncated:true});
  expect(compareRevisions('same','same').changes).toEqual([]);
 });
});
