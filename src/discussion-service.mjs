import {currentMemberActions} from './workspace-policy.mjs';
import {canonical,fail,id,keys} from './contracts.mjs';
import {startDiscussionCodex,recoverDiscussionCodex} from './discussion-codex.mjs';

const terminal=new Set(['completed','failed','interrupted']);
const located=['projectId','objectId','threadId','turnId'];
const safeDiagnostic=error=>/^[A-Z][A-Z0-9_]+$/.test(error?.code??'')?error.code:'DISCUSSION_CLIENT_FAILED';
export function createDiscussionService({core,runtime,start=startDiscussionCodex,recover=recoverDiscussionCodex,qualification='pending_real'}) {
  const host=core.discussionHost(),active=new Map();let closed=false;
  function current(e,p){
    if(closed)fail('DISCUSSION_HOST_STOPPED');
    if(e.projectId!==p.projectId)fail('PROJECT_NOT_ALLOWED');id(p.projectId);
    if(p.objectId!==null)id(p.objectId);
    if(p.routeId!==undefined)id(p.routeId);
    core.queryForMember({projectId:e.projectId,type:'project'},e.session);
  }
  const scope=(e,p)=>{
    const routeId=p.routeId??core.queryForMember({projectId:e.projectId,type:'storyRoutes',homeBranchId:e.branchId},e.session).routes.find(route=>route.isDefault)?.routeId;
    if(!routeId)fail('DISCUSSION_ROUTE_MISMATCH');return {projectId:e.projectId,branchId:e.branchId,objectId:p.objectId,routeId};
  };
  const allow=e=>{if(!currentMemberActions(core,e).includes('controlAgent')||!currentMemberActions(core,e).includes('executeAgent'))fail('ACTION_NOT_ALLOWED');};
  const configured=()=>{if(!runtime?.resolve)fail('DISCUSSION_RUNTIME_NOT_CONFIGURED');};
  const read=(e,p)=>host.read({...scope(e,p),threadId:p.threadId},e.session);
  const locate=(e,p)=>{const value=read(e,p),turn=value.turns.find(t=>t.turnId===p.turnId);if(!turn)fail('DISCUSSION_NOT_FOUND');return {thread:value.thread,turn};};
  const observation=(locator,patch,entry)=>{
    const value={...patch};if(entry?.cancelRequested&&value.status==='running')delete value.status;
    if(Object.keys(value).length)host.observe({...locator,patch:value});
  };
  const observedView=turn=>['submitted','running','cancel_requested'].includes(turn.status)&&!active.has(turn.turnId)?{...turn,recordedStatus:turn.status,status:'unknown',diagnostic:turn.diagnostic??'DISCUSSION_RESULT_MUST_BE_RECONCILED'}:turn;
  async function invoke(method,p,e){
    current(e,p);const base=['projectId','objectId'];
    if(method==='readDiscussionState'||method==='refreshDiscussionConfiguration'){
      keys(p,[...base,'routeId'],base);const currentScope=scope(e,p);if(method==='refreshDiscussionConfiguration'){allow(e);configured();host.list(currentScope,e.session);const accounts=await runtime.catalog({refresh:true});current(e,p);return {accounts};}
      const threads=host.list(currentScope,e.session).map(thread=>{
        const turns=host.read({...currentScope,threadId:thread.threadId},e.session).turns;
        return {...thread,title:turns[0].instruction.slice(0,160),turnCount:turns.length,status:observedView(turns.at(-1)).status};
      });
      const visible=new Set(threads.map(t=>t.threadId));return {enabled:!!runtime?.resolve&&e.actions.includes('controlAgent')&&e.actions.includes('executeAgent'),mode:runtime?.mode??'unconfigured',qualification:runtime?.mode==='synthetic'?'synthetic':qualification,accounts:null,threads,activeTurnIds:[...active.values()].filter(x=>x.projectId===e.projectId&&x.actorId===e.actorId&&x.objectId===p.objectId&&visible.has(x.threadId)).map(x=>x.turnId)};
    }
    if(method==='readDiscussion'){
      keys(p,[...base,'threadId','routeId'],[...base,'threadId']);id(p.threadId);const value=read(e,p);return {...value,turns:value.turns.map(observedView)};
    }
    if(method==='prepareDiscussion'){
      allow(e);const fields=[...base,'commandId','threadId','expectedLastTurnId','selection','instruction','materials'];keys(p,[...fields,'replyReference','routeId'],fields,'DISCUSSION_INVALID_REQUEST');
      const input={...p,branchId:e.branchId},replayed=host.replay(input,e.session);if(replayed)return replayed;
      configured();await runtime.resolve(p.selection);current(e,p);allow(e);return host.prepare(input,e.session);
    }
    if(method==='startDiscussion'){
      allow(e);keys(p,[...located,'routeId'],located);const original=locate(e,p);
      if(original.turn.status!=='prepared')return {threadId:p.threadId,turnId:p.turnId,status:observedView(original.turn).status,replayed:true};
      configured();if(active.size)fail('DISCUSSION_RUNTIME_BUSY');
      const selected=await runtime.resolve(original.thread.selection);current(e,p);allow(e);
      const latest=locate(e,p);if(canonical(latest.thread.selection)!==canonical(original.thread.selection))fail('EXECUTOR_CONFIGURATION_MISMATCH');
      if(active.size)fail('DISCUSSION_RUNTIME_BUSY');
      const locator={projectId:e.projectId,threadId:p.threadId,turnId:p.turnId},claimed=host.claim(locator);
      if(!claimed.claimed)return {threadId:p.threadId,turnId:p.turnId,status:observedView(claimed.turn).status,replayed:true};
      const entry={...locator,actorId:e.actorId,objectId:p.objectId,cancelRequested:false};active.set(p.turnId,entry);
      try{
        entry.pending=Promise.resolve().then(()=>start({runtime:selected,thread:claimed.thread,turn:claimed.turn,onObservation:patch=>observation(locator,patch,entry)}));
        const handle=await entry.pending;entry.handle=handle;
        entry.completion=handle.completion.then(result=>observation(locator,result,entry),error=>observation(locator,{status:'unknown',diagnostic:safeDiagnostic(error)},entry)).finally(()=>active.delete(p.turnId));
        entry.completion.catch(()=>{});
        if(entry.cancelRequested||closed)await handle.cancel?.();
        return {threadId:p.threadId,turnId:p.turnId,status:'submitted',replayed:false};
      }catch(error){
        active.delete(p.turnId);host.observe({...locator,patch:{status:'failed',diagnostic:safeDiagnostic(error)}});throw error;
      }
    }
    if(method==='recoverDiscussion'){
      allow(e);keys(p,[...located,'routeId'],located);const value=locate(e,p);
      if(terminal.has(value.turn.status)||value.turn.status==='prepared')return {...value.turn,replayed:true};
      if(active.has(p.turnId))fail('DISCUSSION_RUNTIME_BUSY');configured();
      const selected=await runtime.resolve(value.thread.selection);current(e,p);allow(e);
      const result=await recover({runtime:selected,...value});
      const patch=result.status==='running'?{...result,status:'unknown',diagnostic:'DISCUSSION_REMOTE_STATUS_UNCONFIRMED'}:result;
      // This observation is already bound to the authorized original turn.
      // It remains durable even if the member session expires during readback.
      return host.observe({projectId:e.projectId,threadId:p.threadId,turnId:p.turnId,patch}).turn;
    }
    if(method==='cancelDiscussion'){
      allow(e);keys(p,[...located,'routeId'],located);const value=locate(e,p);
      if(terminal.has(value.turn.status))return {...value.turn,replayed:true};
      const locator={projectId:e.projectId,threadId:p.threadId,turnId:p.turnId};
      if(value.turn.status==='prepared')return host.observe({...locator,patch:{status:'interrupted',diagnostic:'DISCUSSION_CANCELLED_BEFORE_START'}}).turn;
      const entry=active.get(p.turnId);if(entry)entry.cancelRequested=true;
      const result=host.observe({...locator,patch:{status:'cancel_requested',diagnostic:'DISCUSSION_CANCEL_UNCONFIRMED'}});
      if(entry){const handle=entry.handle??await entry.pending;await handle.cancel?.();}
      return result.turn;
    }
    fail('NOT_FOUND');
  }
  async function close(){
    if(closed)return;closed=true;
    await Promise.allSettled([...active.values()].map(async entry=>{
      entry.cancelRequested=true;
      try{host.observe({projectId:entry.projectId,threadId:entry.threadId,turnId:entry.turnId,patch:{status:'cancel_requested',diagnostic:'DISCUSSION_HOST_STOPPED'}});}catch{}
      const handle=entry.handle??await entry.pending;await handle.cancel?.();await(entry.completion??handle.completion);
    }));
  }
  return Object.freeze({invoke,close});
}
