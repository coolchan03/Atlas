import {VoiceTurnGate} from '../../../src/components/ChatInput/voiceTurn';
describe('voice turn ownership',()=>{
  it('invalidates stale callbacks after cancellation and a newer recording',()=>{
    const g=new VoiceTurnGate(),a=g.begin('a','audio')!;
    expect(g.begin('a','audio')).toBeNull();
    g.cancel();
    const b=g.begin('b','audio')!;
    expect(g.matches(a,'a','audio')).toBe(false);
    expect(g.finish(a)).toBe(false);
    expect(g.matches(b,'b','audio')).toBe(true);
    expect(g.finish(b)).toBe(true);
  });
  it('rejects late results after switching chat or leaving call mode',()=>{
    const g=new VoiceTurnGate(),t=g.begin('a','audio')!;
    expect(g.matches(t,'b','audio')).toBe(false);
    expect(g.matches(t,'a','chat')).toBe(false);
    expect(g.matches(t,'a','audio')).toBe(true);
  });
});
