import { createServer } from 'node:http';
import { readFileSync, lstatSync } from 'node:fs';
import { Core, DomainError, newId } from './core.mjs';
import { keys, id, fail } from './contracts.mjs';
import { token, validateReviewHost } from './review.mjs';

export function readWorkspacePolicy(path) {
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(stat.mode&0o077)) fail('UNTRUSTED_MEMBER_POLICY');
  return JSON.parse(readFileSync(path,'utf8'));
}
function validatePolicy(policy) {
  keys(policy,['actorId','projects'],['actorId','projects'],'INVALID_WORKSPACE_POLICY');id(policy.actorId);
  if(!Array.isArray(policy.projects)||!policy.projects.length) fail('INVALID_WORKSPACE_POLICY');
  const seen=new Set();
  for(const p of policy.projects) {
    keys(p,['projectId','branchId','members'],['projectId','branchId','members'],'INVALID_WORKSPACE_POLICY');id(p.projectId);id(p.branchId);
    validateReviewHost({members:p.members,confirm:()=>{}});
    if(seen.has(p.projectId)) fail('INVALID_WORKSPACE_POLICY');seen.add(p.projectId);
    if(!p.members.some(m=>m.actorId===policy.actorId&&m.uid===process.getuid())) fail('NOT_PROJECT_MEMBER');
  }
}
const resources={
  '/':['../web/workspace.html','text/html; charset=utf-8'],
  '/workspace.js':['../web/workspace.js','text/javascript; charset=utf-8'],
  '/workspace.css':['../web/workspace.css','text/css; charset=utf-8']
};

// Operator-launched, local single-member UI host. No arbitrary command, actor,
// filesystem, SQL, session-minting or approval-token route is exposed.
export async function startWorkspace({root,policy}) {
  validatePolicy(policy);policy=structuredClone(policy);
  const entries=new Map(),pending=new Map(),core=new Core(root);
  for(const p of policy.projects) {
    core.query({projectId:p.projectId,type:'branch',branchId:p.branchId});
    const host=new Core(root,{members:p.members,confirm:()=>{throw new Error('UI_CONFIRMATION_REQUIRED');}});
    entries.set(p.projectId,{...p,session:host.openReviewSession(p.projectId,policy.actorId)});
  }
  const launchKey=token(),access=token(),cookieName='workbench_'+token().slice(0,12);
  let origin;
  function entry(projectId) {id(projectId);const e=entries.get(projectId);if(!e) fail('PROJECT_NOT_ALLOWED');return e;}
  function scope(p) {const e=entry(p.projectId);id(p.objectId);core.query({projectId:p.projectId,type:'document',objectId:p.objectId});return e;}
  const command=(e,type,payload,commandId=newId())=>({projectId:e.projectId,commandId,type,expectedVersion:null,payload});
  function cancel(reviewId) {
    const p=pending.get(reviewId);if(!p) return;
    clearTimeout(p.timer);pending.delete(reviewId);p.release('');
  }
  async function api(path,p) {
    if(path==='/api/projects') {
      keys(p,[],[]);
      return policy.projects.map(e=>({project:core.query({projectId:e.projectId,type:'project'}),branch:core.query({projectId:e.projectId,type:'branch',branchId:e.branchId}),member:e.members.find(m=>m.actorId===policy.actorId)}));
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
      keys(p,fields,fields);const e=entry(p.projectId);
      const {projectId,commandId,expectedVersion,...payload}=p;
      return core.execute({projectId:e.projectId,commandId,expectedVersion,type:ordering?'orderEpisode':'organizeDocument',payload});
    }
    if(path==='/api/document') {
      keys(p,['projectId','objectId'],['projectId','objectId']);const e=scope(p);
      return core.query({...p,type:'workspaceDocument',branchId:e.branchId});
    }
    if(path==='/api/save') {
      keys(p,['projectId','objectId','commandId','expectedHead','text'],['projectId','objectId','commandId','expectedHead','text']);const e=scope(p);id(p.commandId);
      if(p.expectedHead!==null) id(p.expectedHead);
      const base=p.expectedHead ? core.query({projectId:e.projectId,type:'revision',revisionId:p.expectedHead}) : null;
      if(base&&base.objectId!==p.objectId) fail('REVISION_OBJECT_MISMATCH');
      // Inputs stay pinned to the exact editing base, never to a newer selection.
      const inputs=base?.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}))??[];
      return core.executeHumanRevision(command(e,'createRevision',{objectId:p.objectId,branchId:e.branchId,expectedHead:p.expectedHead,parentRevisionIds:p.expectedHead?[p.expectedHead]:[],content:{schema:'text/v1',text:p.text},inputs},p.commandId),e.session);
    }
    if(path==='/api/review') {
      keys(p,['projectId','objectId','revisionId','expectedSelection','reason','action'],['projectId','objectId','revisionId','expectedSelection','reason','action']);const e=scope(p);
      if(!['approveRevision','adoptRevision'].includes(p.action)) fail('INVALID_REVIEW_ACTION');
      if(pending.size>=32) fail('TOO_MANY_PENDING_REVIEWS');
      const c=command(e,p.action,{branchId:e.branchId,objectId:p.objectId,revisionId:p.revisionId,expectedSelection:p.expectedSelection,baseline:'current',reason:p.reason});
      const reviewId=newId();let view,challenge,release;
      const host=new Core(root,{members:e.members,confirm:(v,c)=>{view=v;challenge=c;return new Promise(resolve=>{release=resolve;});}});
      const completion=host.confirmReview(c,e.session).then(approvalToken=>host.execute({...c,approvalToken}));
      completion.catch(()=>{}); // Cancellation/expiry can occur before another HTTP request.
      if(!view) return await completion;
      const timer=setTimeout(()=>cancel(reviewId),5*60*1000);timer.unref();
      pending.set(reviewId,{release,completion,timer});
      return {reviewId,view,challenge};
    }
    if(path==='/api/confirm') {
      keys(p,['reviewId','answer'],['reviewId','answer']);id(p.reviewId);
      if(typeof p.answer!=='string'||p.answer.length>100) fail('INVALID_COMMAND');
      const review=pending.get(p.reviewId);if(!review) fail('REVIEW_NOT_PENDING');
      pending.delete(p.reviewId);clearTimeout(review.timer);review.release(p.answer);
      return await review.completion;
    }
    fail('NOT_FOUND');
  }
  const server=createServer(async(req,res)=>{
    const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    try {
      if(req.headers.host!==new URL(origin).host) fail('FORBIDDEN');
      const pathname=new URL(req.url,origin).pathname;
      if(req.method==='GET'&&Object.hasOwn(resources,pathname)) {
        const [file,type]=resources[pathname];res.writeHead(200,{'Content-Type':type});res.end(readFileSync(new URL(file,import.meta.url)));return;
      }
      if(req.method!=='POST'||!req.url.startsWith('/api/')) fail('NOT_FOUND');
      if(req.headers.origin!==origin||req.headers['content-type']!=='application/json') fail('FORBIDDEN');
      if(req.url!=='/api/connect'&&!(req.headers.cookie??'').split(';').some(v=>v.trim()===`${cookieName}=${access}`)) fail('FORBIDDEN');
      const chunks=[];let bytes=0;
      for await(const chunk of req) {bytes+=chunk.length;if(bytes>1024*1024) fail('REQUEST_TOO_LARGE');chunks.push(chunk);}
      let p;try {p=JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {fail('INVALID_JSON');}
      if(req.url==='/api/connect') {
        keys(p,['key'],['key']);if(p.key!==launchKey) fail('FORBIDDEN');
        res.setHeader('Set-Cookie',`${cookieName}=${access}; HttpOnly; SameSite=Strict; Path=/`);send(200,{ok:true});return;
      }
      send(200,{ok:true,result:await api(req.url,p)});
    } catch(error) {
      const code=error instanceof DomainError ? error.code : 'WORKSPACE_ERROR';
      send(code==='FORBIDDEN'?403:code==='NOT_FOUND'?404:409,{ok:false,error:{code}});
    }
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  origin=`http://127.0.0.1:${server.address().port}`;
  return {url:origin+'/#'+launchKey,close:async()=>{
    for(const key of pending.keys()) cancel(key);
    const done=new Promise(resolve=>server.close(resolve));server.closeAllConnections();await done;
  }};
}
