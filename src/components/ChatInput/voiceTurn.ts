/** A recording belongs to exactly one conversation and interface mode.
 * Native promises can settle after cancellation; only the owning turn may deliver them.
 */
export type VoiceTurn = {readonly serial:number;readonly conversationId:string|null;readonly mode:string};
export class VoiceTurnGate {
  private serial=0;
  private owner:VoiceTurn|null=null;
  begin(conversationId:string|null,mode:string):VoiceTurn|null {
    if(this.owner)return null;
    const turn={serial:++this.serial,conversationId,mode};
    this.owner=turn;
    return turn;
  }
  current():VoiceTurn|null{return this.owner;}
  owns(turn:VoiceTurn|null):turn is VoiceTurn{return turn!==null&&this.owner===turn;}
  matches(turn:VoiceTurn|null,conversationId:string|null,mode:string):turn is VoiceTurn {
    return this.owns(turn)&&turn.conversationId===conversationId&&turn.mode===mode;
  }
  finish(turn:VoiceTurn|null):boolean{
    if(!this.owns(turn))return false;
    this.owner=null;return true;
  }
  cancel():void{this.owner=null;}
}
