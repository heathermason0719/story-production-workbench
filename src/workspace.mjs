import { workspaceReuse } from './workspace-reuse.mjs';
import { workspaceEdit } from './workspace-edit.mjs';
import { workspaceAudio } from './workspace-audio.mjs';
import { workspaceVideos } from './workspace-videos.mjs';
import { workspaceImages } from './workspace-images.mjs';
import { workspaceAV } from './workspace-av.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { Core, DomainError } from './core.mjs';
import { keys, id, fail, newId } from './contracts.mjs';
import { token } from './review.mjs';
import { workspaceAgent } from './workspace-agent.mjs';
import { workspaceNavigation } from './workspace-navigation.mjs';
import { workspaceMaterials } from './workspace-materials.mjs';
import { createWritingService } from './writing-service.mjs';
import { createDiscussionService } from './discussion-service.mjs';
import {createMediaService} from './media-service.mjs';
import {workspaceNotes} from './workspace-notes.mjs';
import {join} from 'node:path';

export { readWorkspacePolicy } from './workspace-policy.mjs';
import { validatePolicy } from './workspace-policy.mjs';
import { createWorkspaceApplication, WRITING_API_VERSION } from './workspace-application.mjs';
const allActions=['edit','organize','approveRevision','adoptRevision'];
const resources={
  '/studio-settings.js':['../web/studio-settings.js','text/javascript; charset=utf-8'],
  '/studio-settings.css':['../web/studio-settings.css','text/css; charset=utf-8'],
  '/studio':['../web/studio.html','text/html; charset=utf-8'],
  '/editor.bundle.js':['../web/editor.bundle.js','text/javascript; charset=utf-8'],
  '/studio.js':['../web/studio.js','text/javascript; charset=utf-8'],
  '/studio-map.js':['../web/studio-map.js','text/javascript; charset=utf-8'],
  '/studio-map.css':['../web/studio-map.css','text/css; charset=utf-8'],
  '/studio-focus.css':['../web/studio-focus.css','text/css; charset=utf-8'],
  '/studio-story-draft.js':['../web/studio-story-draft.js','text/javascript; charset=utf-8'],
  '/studio-help.js':['../web/studio-help.js','text/javascript; charset=utf-8'],
  '/studio-state.js':['../web/studio-state.js','text/javascript; charset=utf-8'],
  '/studio-api.js':['../web/studio-api.js','text/javascript; charset=utf-8'],
  '/studio.css':['../web/studio.css','text/css; charset=utf-8'],
  '/studio-editor.js':['../web/studio-editor.js','text/javascript; charset=utf-8'],
  '/studio-creation.js':['../web/studio-creation.js','text/javascript; charset=utf-8'],
  '/studio-trash.js':['../web/studio-trash.js','text/javascript; charset=utf-8'],
  '/studio-takes.js':['../web/studio-takes.js','text/javascript; charset=utf-8'],
  '/studio-takes.css':['../web/studio-takes.css','text/css; charset=utf-8'],
  '/studio-take-results.js':['../web/studio-take-results.js','text/javascript; charset=utf-8'],
  '/studio-take-form.js':['../web/studio-take-form.js','text/javascript; charset=utf-8'],
  '/studio-visual-prep.js':['../web/studio-visual-prep.js','text/javascript; charset=utf-8'],
  '/studio-production.js':['../web/studio-production.js','text/javascript; charset=utf-8'],
  '/studio-production-generation.js':['../web/studio-production-generation.js','text/javascript; charset=utf-8'],
  '/studio-production.css':['../web/studio-production.css','text/css; charset=utf-8'],
  '/studio-media.js':['../web/studio-media.js','text/javascript; charset=utf-8'],
  '/studio-media.css':['../web/studio-media.css','text/css; charset=utf-8'],
  '/studio-assistant.js':['../web/studio-assistant.js','text/javascript; charset=utf-8'],
  '/studio-notes.js':['../web/studio-notes.js','text/javascript; charset=utf-8'],
  '/studio-presentation.js':['../web/studio-presentation.js','text/javascript; charset=utf-8'],
  '/writing-client.js':['../web/writing-client.js','text/javascript; charset=utf-8'],
  '/write':['../web/writing.html','text/html; charset=utf-8'],
  '/writing.js':['../web/writing.js','text/javascript; charset=utf-8'],
  '/writing-api.js':['../web/writing-api.js','text/javascript; charset=utf-8'],
  '/writing.css':['../web/writing.css','text/css; charset=utf-8'],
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

// Fixed, audited vendor assets; no client-controlled filesystem path.
for(const file of ['reset.css','layout.css','project-picker.css','workbench.css','main-agent.css','markdown.css','editor.css','agent-card.css','modal.css','forms.css','v1-additions.css','dark.css','markdown-it.min.js'])resources['/studio-vendor/'+file]=['../web/vendor/screenwriter-1.8.8/'+file,file.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8'];

// Operator-launched local member-capability host. No arbitrary command, actor,
// filesystem, SQL, session-minting or approval-token route is exposed.
export async function startWorkspace({root,policy,avRuntime,reuseSources=[],reentryLifetimeMs=5*60*1000,provisioning,writingRuntime,writingStart,discussionRuntime=writingRuntime,discussionStart,discussionRecover,discussionQualification,listenPort=0,notesDirectory=join(root,'.workbench-notes'),notePicker,mediaRuntime,serviceSettings,mediaLeases}) {
  if(!Number.isSafeInteger(listenPort)||listenPort<0||listenPort>65535)fail('INVALID_WORKSPACE_PORT');
  if(!Number.isSafeInteger(reentryLifetimeMs)||reentryLifetimeMs<1||reentryLifetimeMs>5*60*1000)fail('INVALID_WORKSPACE_POLICY');
  const actorIds=validatePolicy(policy,{provisioningActorId:provisioning?.owner.actorId});policy=structuredClone(policy);
  const identities=new Map(),accesses=new Map(),core=new Core(root);
  const cookieName='workbench_'+token().slice(0,12);
  for(const actorId of actorIds){
    const entries=new Map();
    for(const p of policy.projects){
      const actions=p.access?.find(a=>a.actorId===actorId)?.actions??(p.access?null:allActions);
      if(!actions)continue;
      core.query({projectId:p.projectId,type:'branch',branchId:p.branchId});
      const host=new Core(root,{members:p.members,confirm:()=>{throw new Error('UI_CONFIRMATION_REQUIRED');}});
      entries.set(p.projectId,{...p,actorId,actions,session:host.openReviewSession(p.projectId,actorId)});
    }
    const operator=provisioning?.owner.actorId===actorId;
    identities.set(token(),{actorId,entries,operator,expiresAt:null});
  }
  const agent=workspaceAgent(core,policy.projects);
  const av=workspaceAV(core,policy.projects,avRuntime);
  // The original native entry always supplies the real (disabled by default)
  // media runtime. Legacy synthetic pages remain an explicit older demo seam.
  const unavailableMedia={api:()=>fail('MEDIA_RUNTIME_NOT_CONFIGURED'),close:async()=>{}};
  const images=mediaRuntime?unavailableMedia:workspaceImages(core,policy.projects);
  const audio=mediaRuntime?unavailableMedia:workspaceAudio(core,policy.projects);
  const videos=mediaRuntime?unavailableMedia:workspaceVideos(core,policy.projects);
  const edit=workspaceEdit(core);
  const reuse=workspaceReuse(core,reuseSources);
  const navigation=workspaceNavigation(core);
  const materials=workspaceMaterials(core);
  const writingService=createWritingService({core,runtime:writingRuntime,...(writingStart?{start:writingStart}:{})});
  const discussionService=createDiscussionService({core,runtime:discussionRuntime,...(discussionStart?{start:discussionStart}:{}),...(discussionRecover?{recover:discussionRecover}:{}),...(discussionQualification?{qualification:discussionQualification}:{})});
  const notes=workspaceNotes({core,directory:notesDirectory,...(notePicker?{picker:notePicker}:{})});
  const mediaService=createMediaService({core,mediaLeases,...(mediaRuntime?{runtime:mediaRuntime}:{}),reuseSources});
  const application=createWorkspaceApplication({core,writingService,discussionService,notes,mediaService,serviceSettings,reviewHost:(e,confirm)=>new Core(root,{members:e.members,confirm}),
    ...(provisioning?{provisionProject:(request,actorId)=>{
      const result=provisioning.create(request,actorId),project=provisioning.projects().find(p=>p.projectId===result.projectId);
      if(!project)fail('PROJECT_CONNECTION_PENDING');
      if(!policy.projects.some(p=>p.projectId===project.projectId))policy.projects.push(project);
      const actions=project.access.find(a=>a.actorId===actorId)?.actions;if(!actions)fail('NOT_PROJECT_MEMBER');
      const host=new Core(root,{members:project.members,confirm:()=>{}});
      const e={...project,actorId,actions,session:host.openReviewSession(project.projectId,actorId)};
      for(const i of [...identities.values(),...accesses.values()])if(i.actorId===actorId)i.entries.set(e.projectId,e);
      application.attachProject(actorId,e);return result;
    }}:{})});
  const writingRoutes={
    '/api/session':'inspectSession','/api/projects':'listProjects','/api/documents':'listDocuments',
    '/api/overview':'readOverview','/api/reading':'readReading','/api/order-episode':'orderEpisode',
    '/api/organize-document':'organizeDocument','/api/document':'readDocument','/api/draft':'saveDraft',
    '/api/save-version':'retainVersion','/api/direction':'forkFromRevision','/api/save':'saveRevision',
    '/api/review':'prepareReview','/api/confirm':'answerReview','/api/review-outcome':'reviewOutcome'
  };
  let origin;
  async function api(path,p,identity) {
    const invoke=(method,input)=>application.invoke(identity.context,{version:WRITING_API_VERSION,method,input});
    if(path==='/api/v1')return application.invoke(identity.context,p);
    if(Object.hasOwn(writingRoutes,path))return invoke(writingRoutes[path],p);
    const entry=()=>application.authorizedEntry(identity.context,p.projectId);
    if(path.startsWith('/api/notes/'))return notes.api(path.slice('/api/notes/'.length),p,identity,projectId=>application.authorizedEntry(identity.context,projectId));
    if(path==='/api/navigation')return navigation.api(path,p,entry());
    if(path.startsWith('/api/material-'))return materials.api(path,p,entry(),input=>invoke('reviewOutcome',input));
    if(path.startsWith('/api/reuse-'))return reuse.api(path,p,entry());
    if(path.startsWith('/api/edit-'))return edit.api(path,p,entry());
    if(path.startsWith('/api/audio-'))return audio.api(path,p,entry());
    if(path.startsWith('/api/video-'))return videos.api(path,p,entry());
    if(path.startsWith('/api/image-'))return images.api(path,p,entry());
    if(path.startsWith('/api/av-'))return av.api(path,p,entry());
    if(path.startsWith('/api/agent-'))return agent.api(path,p,entry());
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
      const chunks=[];let bytes=0,prefix='';
      const fileMethods=['previewMediaFile','importMediaFile'],legacyFile=['/api/image-import','/api/audio-import'].includes(req.url);
      // The application client writes the small envelope before its input.
      // Only explicit file methods may cross the ordinary one-MiB boundary;
      // the fully parsed method is checked again to reject duplicate-key tricks.
      const fileEnvelope=()=>req.url==='/api/v1'&&/^\s*\{\s*"version"\s*:\s*"workbench\/writing\/v1"\s*,\s*"method"\s*:\s*"(?:previewMediaFile|importMediaFile)"\s*,\s*"input"\s*:/.test(prefix);
      for await(const chunk of req) {bytes+=chunk.length;if(prefix.length<8192)prefix+=chunk.toString('utf8').slice(0,8192-prefix.length);if(bytes>23*1024*1024||bytes>1024*1024&&!legacyFile&&!fileEnvelope())fail('REQUEST_TOO_LARGE');chunks.push(chunk);}
      let p;try {p=JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {fail('INVALID_JSON');}
      if(bytes>1024*1024&&!legacyFile&&!(req.url==='/api/v1'&&p.version===WRITING_API_VERSION&&fileMethods.includes(p.method)))fail('REQUEST_TOO_LARGE');
      if(req.url==='/api/connect') {
        keys(p,['key'],['key']);const next=identities.get(p.key);if(!next)fail('FORBIDDEN');
        if(next.expiresAt!==null&&next.expiresAt<=Date.now())fail('REENTRY_LINK_EXPIRED');
        if(identity&&identity.actorId!==next.actorId)fail('SESSION_MEMBER_MISMATCH');
        let connected=next;
        if(next.reentry){
          const entries=new Map();
          for(const [projectId,e] of next.entries){
            const host=new Core(root,{members:e.members,confirm:()=>{}});
            entries.set(projectId,{...e,session:host.reenterReviewSession(projectId,next.actorId)});
          }
          connected={actorId:next.actorId,entries,operator:next.operator};
          // Consume once, invalidate old access and pending confirmations.
          for(const [key,value] of identities)if(value.actorId===next.actorId)identities.delete(key);
          for(const [key,value] of accesses)if(value.actorId===next.actorId){application.releaseContext(value.context);accesses.delete(key);}
        }
        const credential=token();accesses.set(credential,{...connected,context:application.createContext(connected)});
        res.setHeader('Set-Cookie',`${cookieName}=${credential}; HttpOnly; SameSite=Strict; Path=/`);send(200,{ok:true});return;
      }
      send(200,{ok:true,result:await api(req.url,p,identity,access)});
    } catch(error) {
      const code=error instanceof DomainError ? error.code : 'WORKSPACE_ERROR';
      send(code==='FORBIDDEN'?403:code==='NOT_FOUND'?404:409,{ok:false,error:{code,...(error instanceof DomainError?error.details:{})}});
    }
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(listenPort,'127.0.0.1',resolve);});
  origin=`http://127.0.0.1:${server.address().port}`;
  const sessions=[...identities].map(([key,i])=>({actorId:i.actorId,url:origin+'/#'+key}));
  return {url:sessions[0].url,sessions,updateAccess:({projectId,actorId,actions})=>{
    // Operator capability only. No HTTP or Agent route can change permissions.
    const candidate=structuredClone(policy),project=candidate.projects.find(p=>p.projectId===projectId);
    const access=project?.access?.find(a=>a.actorId===actorId);if(!access)fail('NOT_PROJECT_MEMBER');
    access.actions=actions;validatePolicy(candidate,{provisioningActorId:provisioning?.owner.actorId});
    const known=[...accesses.values(),...identities.values()].find(i=>i.actorId===actorId&&i.entries.has(projectId));
    const e=known?.entries.get(projectId);if(!e)fail('NOT_PROJECT_MEMBER');
    const change=core.controlHost([{actorId,actions:['permissions']}]).execute({projectId,commandId:newId(),type:'setMemberPermissions',expectedVersion:core.query({projectId,type:'projectControl'}).version,payload:{actorId,actions:[...actions]}},e.session);
    if(change.status!=='applied')fail('CONTROL_NOT_CURRENT');
    if(['controlAgent','executeAgent'].some(a=>e.actions.includes(a)&&!actions.includes(a))){
      const state=core.query({projectId,type:'projectControl'}),revoked=new Set(state.history.filter(r=>r.kind==='revokeProductionAuthorization').map(r=>r.payload.authorizationId));
      let version=state.version;
      for(const a of state.authorizations.filter(a=>a.actor.actorId===actorId&&!revoked.has(a.id))){
        const result=core.controlHost([{actorId,actions:['revoke']}]).execute({projectId,commandId:newId(),type:'revokeProductionAuthorization',expectedVersion:version++,payload:{text:'本机操作权限已撤销',authorizationId:a.id}},e.session);
        if(result.status!=='applied')fail('CONTROL_NOT_CURRENT');
      }
    }
    policy.projects.find(p=>p.projectId===projectId).access.find(a=>a.actorId===actorId).actions=[...actions];
    for(const i of [...identities.values(),...accesses.values()])if(i.actorId===actorId&&i.entries.has(projectId))i.entries.get(projectId).actions=[...actions];
    application.updateActions(projectId,actorId,actions);
  },reenterConnected:actorId=>{
    // Native operator action only. It can renew an already open page without
    // asking the browser to mint a session or discard its unconfirmed buffer.
    const known=[...accesses.values(),...identities.values()].find(i=>i.actorId===actorId);if(!known)fail('NOT_PROJECT_MEMBER');
    const entries=new Map();
    for(const [projectId,e]of known.entries){const host=new Core(root,{members:e.members,confirm:()=>{}});entries.set(projectId,{...e,session:host.reenterReviewSession(projectId,actorId)});}
    const next={actorId,entries,operator:known.operator};
    for(const [key,i]of identities)if(i.actorId===actorId)identities.delete(key);
    for(const [key,i]of accesses)if(i.actorId===actorId){application.releaseContext(i.context);accesses.set(key,{...next,context:application.createContext(next)});}
    const key=token();identities.set(key,{...next,expiresAt:Date.now()+reentryLifetimeMs});return {actorId,url:origin+'/write#'+key};
  },issueReentry:actorId=>{
    // Only the operator receives this closure; there is no HTTP mint route.
    const original=sessions.find(s=>s.actorId===actorId);if(!original)fail('NOT_PROJECT_MEMBER');
    const known=[...accesses.values(),...identities.values()].find(i=>i.actorId===actorId);
    if(!known)fail('NOT_PROJECT_MEMBER');
    for(const [key,i] of identities)if(i.actorId===actorId&&i.reentry)identities.delete(key);
    const key=token(),expiresAt=Date.now()+reentryLifetimeMs;identities.set(key,{actorId,entries:known.entries,operator:known.operator,reentry:true,expiresAt});
    return {actorId,url:origin+'/edit#'+key,expiresAt};
  },resumeCreations:()=>writingService.resumeCreations([...new Map([...identities.values(),...accesses.values()].flatMap(i=>[...i.entries.values()].map(e=>[e.projectId+'/'+e.actorId,e]))).values()]),resumeMedia:()=>mediaService.resume([...new Map([...identities.values(),...accesses.values()].flatMap(i=>[...i.entries.values()].map(e=>[e.projectId+'/'+e.actorId,e]))).values()]),close:async()=>{
    await Promise.all([writingService.close(),discussionService.close(),mediaService.close()]);
    await images.close();
    await videos.close();
    await audio.close();
    await av.close();
    await agent.close();
    application.close();
    const done=new Promise(resolve=>server.close(resolve));server.closeAllConnections();await done;
  }};
}
