import current,{CouncilLedger as ExistingCouncilLedger} from './workers-ai-pilot.mjs';
export {PrivateAttachmentProbe,PrivatePreviewStore} from './workers-ai-pilot.mjs';
import {receiveRexEvent,triggerURL} from './rex-event.mjs';
import {receiveRexRole,rexRoleEngine,roleBase} from './rex-role.mjs';
const dedicatedFixture='synthetic-rex-event-20261216-v1';

// The public worker is unchanged; only a caller holding the internal TEST binding can reach this.
export default current;
export class CouncilLedger extends ExistingCouncilLedger {
  async fetch(request){
    if(request.url.startsWith(roleBase))return receiveRexRole(request,this.state,this.env);
    if (new URL(request.url).pathname !== '/rex-event-test') return super.fetch(request);
    const e=this.env;
    const valid=e.AXI_P0_SYNTHETIC_TEST==='yes' && e.P0_REX_EVENT_TEST==='isolated-one-shot-v1' &&
      e.P0_TEST_LEDGER?.idFromName(dedicatedFixture).toString()===this.state.id.toString() &&
      request.url===triggerURL && typeof e.AI?.run==='function';
    return receiveRexEvent(request,{state:this.state,engine:valid?rexRoleEngine(e.P0_TEST_LEDGER):null,authorizedFixture:valid});
  }
}
