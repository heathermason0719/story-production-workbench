import { workspaceReuse } from './workspace-reuse.mjs';
import { workspaceEdit } from './workspace-edit.mjs';
import { workspaceAudio } from './workspace-audio.mjs';
import { workspaceVideos } from './workspace-videos.mjs';
import { workspaceImages } from './workspace-images.mjs';
import { workspaceAV } from './workspace-av.mjs';
import { createServer } from 'node:http';
import { readFileSync, lstatSync } from 'node:fs';
import { Core, DomainError, newId } from './core.mjs';
import { keys, id, fail } from './contracts.mjs';
import { token, validateReviewHost } from './review.mjs';
import { workspaceAgent } from './workspace-agent.mjs';
import { workspaceNavigation } from './workspace-navigation.mjs';
import { workspaceMaterials } from './workspace-materials.mjs';

export function readWorkspacePolicy(path) {
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(stat.mode&0o077)) fail('UNTRUSTED_MEMBER_POLICY');
  return JSON.parse(readFileSync(path,'utf8'));
}
const allActions=['edit','organize','approveRevision','adoptRevision'];
function validatePolicy(policy) {
  const multi=Object.hasOwn(policy,'actorIds');
  keys(policy,[multi?'actorIds':'actorId','projects'],[multi?'actorIds':'actorId','projects'],'INVALID_WORKSPACE_POLICY');
  const actorIds=multi?policy.actorIds:[policy.actorId];
  if(!Array.isArray(actorIds)||!actorIds.length||new Set(actorIds).size!==actorIds.length)fail('INVALID_WORKSPACE_POLICY');
  actorIds.forEach(a=>id(a));
  if(!Array.isArray(policy.projects)||!policy.projects.length) fail('INVALID_WORKSPACE_POLICY');
  const seen=new Set();
  for(const p of policy.projects) {
    keys(p,['projectId','branchId','members','access','avCodex'],['projectId','branchId','members',...(multi?['access']:[])],'INVALID_WORKSPACE_POLICY');id(p.projectId);id(p.branchId);
    if(Object.hasOwn(p,'avCodex')){keys(p.avCodex,['model','version','reasoningEffort'],['model','version','reasoningEffort'],'INVALID_WORKSPACE_POLICY');if(typeof p.avCodex.model!=='string'||!p.avCodex.model.trim()||typeof p.avCodex.version!=='string'||!p.avCodex.version.trim()||!['low','medium','high'].includes(p.avCodex.reasoningEffort))fail('INVALID_WORKSPACE_POLICY');}
    validateReviewHost({members:p.members,confirm:()=>{}});
    if(seen.has(p.projectId)) fail('INVALID_WORKSPACE_POLICY');seen.add(p.projectId);
    if(p.access){
      if(!Array.isArray(p.access)||new Set(p.access.map(a=>a.actorId)).size!==p.access.length)fail('INVALID_WORKSPACE_POLICY');
      for(const a of p.access){
        keys(a,['actorId','actions'],['actorId','actions'],'INVALID_WORKSPACE_POLICY');
        if(!actorIds.includes(a.actorId)||!p.members.some(m=>m.actorId===a.actorId&&m.uid===process.getuid()))fail('NOT_PROJECT_MEMBER');
        if(!Array.isArray(a.actions)||new Set(a.actions).size!==a.actions.length||a.actions.some(v=>![...allActions,'controlAgent','executeAgent'].includes(v)))fail('INVALID_WORKSPACE_POLICY');
      }
    }else if(!p.members.some(m=>m.actorId===policy.actorId&&m.uid===process.getuid()))fail('NOT_PROJECT_MEMBER');
  }
  for(const a of actorIds)if(!policy.projects.some(p=>p.access?p.access.some(x=>x.actorId===a):a===policy.actorId))fail('NOT_PROJECT_MEMBER');
  return actorIds;
}
const resources={
  '/materials':['../web/materials.html','text/html; charset=utf-8'],
  '/materials.js':['../web/materials.js','text/javascript; charset=utf-8'],
  '/overview':['../web/overview.html','text/html; charset=utf-8'],
  '/overview.js':['../web/overview.js','text/javascript; charset=utf-8'],
  '/navigation.js':['../web/navigation.js','text/javascript; charset=utf-8'],
  '/navigation-state.js':['../web/navigation-state.js','text/javascript; charset=utf-8'],
  '/reuse':['../web/reuse.html','text/html; charset=utf-8'],
  '/reuse.js':['../web/reuse.js','text/javascript; charset=utf-8'],
  '/edit':['../web/edit.html','text/html; charset=utf-8'],
  '/edit.js':['../web/edit.js','text/javascript; charset=utf-8'],
  '/edit-compose.mjs':['./edit-compose.mjs','text/javascript; charset=utf-8'],
  '/edit-adjust.mjs':['./edit-adjust.mjs','text/javascript; charset=utf-8'],
  '/edit-player.js':['../web/edit-player.js','text/javascript; charset=utf-8'],
  '/':['../web/workspace.html','text/html; charset=utf-8'],
  '/audio':['../web/audio.html','text/html; charset=utf-8'],
  '/audio.js':['../web/audio.js','text/javascript; charset=utf-8'],
  '/videos':['../web/videos.html','text/html; charset=utf-8'],
  '/videos.js':['../web/videos.js','text/javascript; charset=utf-8'],
  '/images':['../web/images.html','text/html; charset=utf-8'],
  '/images.js':['../web/images.js','text/javascript; charset=utf-8'],
  '/av':['../web/av.html','text/html; charset=utf-8'],
  '/av.js':['../web/av.js','text/javascript; charset=utf-8'],
  '/av-browser.js':['../web/av-browser.js','text/javascript; charset=utf-8'],
  '/source-range.js':['../web/source-range.js','text/javascript; charset=utf-8'],
  '/workspace.js':['../web/workspace.js','text/javascript; charset=utf-8'],
  '/workspace.css':['../web/workspace.css','text/css; charset=utf-8']
};

// Operator-launched local member-capability host. No arbitrary command, actor,
// filesystem, SQL, session-minting or approval-token route is exposed.
export async function startWorkspace({root,policy,avRuntime,reuseSources=[],sessionLifetimeMs,reentryLifetimeMs=5*60*1000}) {
  if(!Number.isSafeInteger(reentryLifetimeMs)||reentryLifetimeMs<1||reentryLifetimeMs>5*60*1000)fail('INVALID_WORKSPACE_POLICY');
  const actorIds=validatePolicy(policy);policy=structuredClone(policy);
  const identities=new Map(),accesses=new Map(),pending=new Map(),core=new Core(root);
  const cookieName='workbench_'+token().slice(0,12);
  for(const actorId of actorIds){
    const entries=new Map();
    for(const p of policy.projects){
      const actions=p.access?.find(a=>a.actorId===actorId)?.actions??(p.access?null:allActions);
      if(!actions)continue;
      core.query({projectId:p.projectId,type:'branch',branchId:p.branchId});
      const host=new Core(root,{members:p.members,confirm:()=>{throw new Error('UI_CONFIRMATION_REQUIRED');},...(sessionLifetimeMs===undefined?{}:{sessionLifetimeMs})});
      entries.set(p.projectId,{...p,actorId,actions,session:host.openReviewSession(p.projectId,actorId)});
    }
    identities.set(token(),{actorId,entries,expiresAt:Date.now()+30*60*1000});
  }
  const agent=workspaceAgent(core,policy.projects);
  const av=workspaceAV(core,policy.projects,avRuntime);
  const images=workspaceImages(core,policy.projects);
  const audio=workspaceAudio(core,policy.projects);
  const videos=workspaceVideos(core,policy.projects);
  const edit=workspaceEdit(core);
  const reuse=workspaceReuse(core,reuseSources);
  const navigation=workspaceNavigation(core);
  const materials=workspaceMaterials(core);
  let origin;
  const command=(e,type,payload,commandId=newId())=>({projectId:e.projectId,commandId,type,expectedVersion:null,payload});
  function cancel(reviewId) {
    const p=pending.get(reviewId);if(!p) return;
    clearTimeout(p.timer);pending.delete(reviewId);p.release('');
  }
  async function api(path,p,identity,access) {
    const {actorId,entries}=identity;
    function entry(projectId) {id(projectId);const e=entries.get(projectId);if(!e)fail('PROJECT_NOT_ALLOWED');core.queryForMember({projectId,type:'project'},e.session);return e;}
    function scope(p) {const e=entry(p.projectId);id(p.objectId);core.query({projectId:p.projectId,type:'document',objectId:p.objectId});return e;}
    function allow(e,action){if(!e.actions.includes(action))fail('ACTION_NOT_ALLOWED');}

    if(path==='/api/session'){
      keys(p,[],[]);
      return {actorId,projects:[...entries.values()].map(e=>{
        const host=new Core(root,{members:e.members,confirm:()=>{}});
        try{return {projectId:e.projectId,actions:e.actions,...host.inspectReviewSession(e.projectId,e.session)};}
        catch(error){return {projectId:e.projectId,actions:e.actions,invalid:true,code:error.code??'INVALID_MEMBER_SESSION'};}
      })};
    }

    if(path==='/api/navigation')return navigation.api(path,p,entry(p.projectId));
    if(path.startsWith('/api/material-'))return materials.api(path,p,entry(p.projectId));
    if(path.startsWith('/api/reuse-'))return reuse.api(path,p,entry(p.projectId));
    if(path.startsWith('/api/edit-'))return edit.api(path,p,entry(p.projectId));
    if(path.startsWith('/api/audio-'))return audio.api(path,p,entry(p.projectId));
    if(path.startsWith('/api/video-'))return videos.api(path,p,entry(p.projectId));
    if(path.startsWith('/api/image-'))return images.api(path,p,entry(p.projectId));
    if(path.startsWith('/api/av-'))return av.api(path,p,entry(p.projectId));
    if(path.startsWith('/api/agent-'))return agent.api(path,p,entry(p.projectId));

    if(path==='/api/projects') {
      keys(p,[],[]);
      return [...entries.values()].map(e=>({project:core.queryForMember({projectId:e.projectId,type:'project'},e.session),branch:core.query({projectId:e.projectId,type:'branch',branchId:e.branchId}),member:e.members.find(m=>m.actorId===actorId),actions:e.actions}));
    }
    if(path==='/api/documents') {
      keys(p,['projectId'],['projectId']);entry(p.projectId);
      return {documents:core.query({...p,type:'documents'}),episodes:core.query({...p,type:'episodes'})};
    }
    if(path==='/api/overview'||path==='/api/reading') {
      keys(p,['projectId'],['projectId']);const e=entry(p.projectId);
      return core.query({...p,type:path==='/api/overview'?'workspaceOverview':'workspaceReading',branchId:e.branchId});
    }
    if(path==='/api/order-episode'||path==='/api/organize-document') {
      const ordering=path==='/api/order-episode';
      const fields=['projectId','objectId','commandId','expectedVersion',...(ordering?['position']:['purpose','episodeId'])];
      keys(p,fields,fields);const e=entry(p.projectId);allow(e,'organize');
      const {projectId,commandId,expectedVersion,...payload}=p;
      return core.executeHumanOrganization({projectId:e.projectId,commandId,expectedVersion,type:ordering?'orderEpisode':'organizeDocument',payload},e.session);
    }
    if(path==='/api/document') {
      keys(p,['projectId','objectId'],['projectId','objectId']);const e=scope(p);
      return core.queryForMember({...p,type:'workspaceDocument',branchId:e.branchId},e.session);
    }
    if(['/api/draft','/api/save-version','/api/direction'].includes(path)) {
      const type={'/api/draft':'saveDraft','/api/save-version':'saveDraftVersion','/api/direction':'createDirection'}[path];
      const fields=['projectId','objectId','commandId',...(type==='createDirection'?['sourceRevisionId','name']:['branchId','expectedDraftVersion',...(type==='saveDraft'?['baseRevisionId','text']:[])])];
      keys(p,fields,fields);const e=scope(p);allow(e,'edit');
      const {projectId,commandId,...payload}=p;
      return core.executeHumanRevision(command(e,type,{...payload,homeBranchId:e.branchId},commandId),e.session);
    }
    if(path==='/api/save') {
      keys(p,['projectId','objectId','commandId','expectedHead','text'],['projectId','objectId','commandId','expectedHead','text']);const e=scope(p);allow(e,'edit');id(p.commandId);
      if(p.expectedHead!==null) id(p.expectedHead);
      const base=p.expectedHead ? core.query({projectId:e.projectId,type:'revision',revisionId:p.expectedHead}) : null;
      if(base&&base.objectId!==p.objectId) fail('REVISION_OBJECT_MISMATCH');
      // Inputs stay pinned to the exact editing base, never to a newer selection.
      const inputs=base?.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}))??[];
      return core.executeHumanRevision(command(e,'createRevision',{objectId:p.objectId,branchId:e.branchId,expectedHead:p.expectedHead,parentRevisionIds:p.expectedHead?[p.expectedHead]:[],content:{schema:'text/v1',text:p.text},inputs},p.commandId),e.session);
    }
    if(path==='/api/review') {
      keys(p,['projectId','objectId','revisionId','expectedSelection','reason','action','baseline','commandId'],['projectId','objectId','revisionId','expectedSelection','reason','action']);const e=scope(p);
      if(p.commandId!==undefined)id(p.commandId);
      if(p.commandId!==undefined){
        // A resolved identifier cannot issue another member's apparent decision.
        let after=0;
        for(;;){const rows=core.query({projectId:e.projectId,type:'events',after,limit:200}),event=rows.find(x=>x.commandId===p.commandId);
          if(event){if(event.result.actorId!==e.actorId)fail('ACTION_NOT_ALLOWED');fail('REVIEW_ALREADY_APPLIED');}
          if(rows.length<200)break;after=rows.at(-1).sequence;
        }
      }
      if(!['approveRevision','adoptRevision','rejectRevision'].includes(p.action)) fail('INVALID_REVIEW_ACTION');
      allow(e,p.action==='rejectRevision'?'approveRevision':p.action);
      if(pending.size>=32) fail('TOO_MANY_PENDING_REVIEWS');
      const c=command(e,p.action,{branchId:e.branchId,objectId:p.objectId,revisionId:p.revisionId,expectedSelection:p.expectedSelection,baseline:p.baseline??'current',reason:p.reason},p.commandId);
      const reviewId=newId();let view,challenge,release;
      const host=new Core(root,{members:e.members,confirm:(v,c)=>{view=v;challenge=c;return new Promise(resolve=>{release=resolve;});}});
      const completion=host.confirmReview(c,e.session).then(approvalToken=>host.execute({...c,approvalToken}));
      completion.catch(()=>{}); // Cancellation/expiry can occur before another HTTP request.
      if(!view) return await completion;
      const timer=setTimeout(()=>cancel(reviewId),5*60*1000);timer.unref();
      pending.set(reviewId,{release,completion,timer,access});
      return {reviewId,view,challenge};
    }
    if(path==='/api/confirm') {
      keys(p,['reviewId','answer'],['reviewId','answer']);id(p.reviewId);
      if(typeof p.answer!=='string'||p.answer.length>100) fail('INVALID_COMMAND');
      const review=pending.get(p.reviewId);if(!review||review.access!==access) fail('REVIEW_NOT_PENDING');
      pending.delete(p.reviewId);clearTimeout(review.timer);review.release(p.answer);
      return await review.completion;
    }
    fail('NOT_FOUND');
  }
  const server=createServer(async(req,res)=>{
    const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; media-src blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    try {
      if(req.headers.host!==new URL(origin).host) fail('FORBIDDEN');
      const pathname=new URL(req.url,origin).pathname;
      if(req.method==='GET'&&Object.hasOwn(resources,pathname)) {
        const [file,type]=resources[pathname];res.writeHead(200,{'Content-Type':type});res.end(readFileSync(new URL(file,import.meta.url)));return;
      }
      if(req.method!=='POST'||!req.url.startsWith('/api/')) fail('NOT_FOUND');
      if(req.headers.origin!==origin||req.headers['content-type']!=='application/json') fail('FORBIDDEN');
      const access=(req.headers.cookie??'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1);
      const identity=accesses.get(access);
      if(req.url!=='/api/connect'&&!identity)fail('FORBIDDEN');
      const chunks=[];let bytes=0;
      for await(const chunk of req) {bytes+=chunk.length;if(bytes>(['/api/image-import','/api/audio-import'].includes(req.url)?23*1024*1024:1024*1024)) fail('REQUEST_TOO_LARGE');chunks.push(chunk);}
      let p;try {p=JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {fail('INVALID_JSON');}
      if(req.url==='/api/connect') {
        keys(p,['key'],['key']);const next=identities.get(p.key);if(!next)fail('FORBIDDEN');
        if(next.expiresAt<=Date.now())fail('REENTRY_LINK_EXPIRED');
        if(identity&&identity.actorId!==next.actorId)fail('SESSION_MEMBER_MISMATCH');
        let connected=next;
        if(next.reentry){
          const entries=new Map();
          for(const [projectId,e] of next.entries){
            const host=new Core(root,{members:e.members,confirm:()=>{},...(sessionLifetimeMs===undefined?{}:{sessionLifetimeMs})});
            entries.set(projectId,{...e,session:host.reenterReviewSession(projectId,next.actorId)});
          }
          connected={actorId:next.actorId,entries};
          // Consume once, invalidate old access and pending confirmations.
          for(const [key,value] of identities)if(value.actorId===next.actorId)identities.delete(key);
          for(const [key,value] of accesses)if(value.actorId===next.actorId){for(const [reviewId,r] of pending)if(r.access===key)cancel(reviewId);accesses.delete(key);}
        }
        const credential=token();accesses.set(credential,connected);
        res.setHeader('Set-Cookie',`${cookieName}=${credential}; HttpOnly; SameSite=Strict; Path=/`);send(200,{ok:true});return;
      }
      send(200,{ok:true,result:await api(req.url,p,identity,access)});
    } catch(error) {
      const code=error instanceof DomainError ? error.code : 'WORKSPACE_ERROR';
      send(code==='FORBIDDEN'?403:code==='NOT_FOUND'?404:409,{ok:false,error:{code,...(error instanceof DomainError?error.details:{})}});
    }
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  origin=`http://127.0.0.1:${server.address().port}`;
  const sessions=[...identities].map(([key,i])=>({actorId:i.actorId,url:origin+'/#'+key}));
  return {url:sessions[0].url,sessions,issueReentry:actorId=>{
    // Only the operator receives this closure; there is no HTTP mint route.
    const original=sessions.find(s=>s.actorId===actorId);if(!original)fail('NOT_PROJECT_MEMBER');
    const known=[...accesses.values(),...identities.values()].find(i=>i.actorId===actorId);
    if(!known)fail('NOT_PROJECT_MEMBER');
    for(const [key,i] of identities)if(i.actorId===actorId&&i.reentry)identities.delete(key);
    const key=token(),expiresAt=Date.now()+reentryLifetimeMs;identities.set(key,{actorId,entries:known.entries,reentry:true,expiresAt});
    return {actorId,url:origin+'/edit#'+key,expiresAt};
  },close:async()=>{
    await images.close();
    await videos.close();
    await audio.close();
    await av.close();
    await agent.close();
    for(const key of pending.keys()) cancel(key);
    const done=new Promise(resolve=>server.close(resolve));server.closeAllConnections();await done;
  }};
}
