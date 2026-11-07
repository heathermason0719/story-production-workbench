import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync,existsSync,realpathSync,readdirSync,cpSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {Core,newId} from '../../../src/core.mjs';
import {canonical,hash} from '../../../src/contracts.mjs';
import {createBackup,restoreBackup} from '../../../src/backup.mjs';
import {createWorkspaceApplication} from '../../../src/workspace-application.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
import {actions,assertStoryRelations,originalA,storyTables} from './story-map-restore.mjs';

const repo=resolve(fileURLToPath(new URL('../../../',import.meta.url))),outputParent=join(repo,'tmp/u2/sm/recovery');
const deniedNativeDirectories=[join(repo,'workspace-data'),'/Users/xiaobaimac/.codex','/Users/xiaobaimac/.codex-alt'];
const sourceSupport=['docs/evidence/u2/story-map-browser.mjs','docs/evidence/u2/ui-actions.mjs','docs/evidence/p2k/fixtures.mjs','docs/evidence/u2/ux-fixtures.mjs','tests/browser-driver.mjs'];
const recoverySupport=['docs/evidence/u2/story-map-recovery.mjs','docs/evidence/u2/story-map-restore.mjs','tests/p0d-support.mjs'];
const requiredGates=['BAccurateFinalPlanOutputsSavedToProduction','manualFulltextRecoveredAfterReloadFromMapAndEdited','selectedUnicodeRepeatedTextExactOutsideBytesAndHumanOrigin','BFourThenHumanOutlineThenExactlyThreeAccurateSuccessors','BPrivateDiscussionDoesNotWriteOrLeakToA','priorAProductionSourceUnchanged','AIOriginAndOrdinalStableAcrossReadAndReload','unknownChecksOriginalRequestWithoutResubmission','stopLateOriginalBytesVisibleWithoutApplying','mapReadKeepsEditorAndFactsWithoutCatalog'];
const writeJSON=(path,value)=>writeFileSync(path,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
function filesIn(directory){return readdirSync(join(repo,directory),{withFileTypes:true}).flatMap(d=>d.isDirectory()?filesIn(join(directory,d.name)):[join(directory,d.name)]);}
function assertSource(source){
 assert.equal(source.schema,'story-map-browser/v1');assert.equal(source.mode,'complete','only the complete browser gate can qualify recovery');assert.equal(source.pass,true);assert.equal(source.closed,true);assert.equal(source.stableTarget,true);assert.deepEqual(source.changedSources,[]);assert.equal(source.realModelCalls,0);assert.equal(source.realAccountReads,0);
 for(const gate of requiredGates)assert.equal(source.gates?.[gate],true,'browser gate '+gate);assert.ok(Object.values(source.gates).every(value=>value===true));
 const bound=new Map(Object.entries(source.sourceSha256??{}).map(([file,digest])=>[resolve(repo,file),digest]));for(const file of [...filesIn('src'),...filesIn('web'),...sourceSupport])assert.ok(bound.has(join(repo,file)),'unbound source '+file);for(const [file,digest]of bound)assert.equal(hash(readFileSync(file)),digest,'browser source changed: '+file);
 assert.ok(source.member?.actorId&&Number.isSafeInteger(source.member.uid),'recorded synthetic member required');assert.ok(source.records?.length>=8);
 return Object.fromEntries(bound);
}
function readRevision(tables,blobs,revisionId){const row=tables.revisions.find(r=>r.id===revisionId);assert.ok(row);return {...row,content:JSON.parse(Buffer.from(blobs[row.content_hash],'base64'))};}
function serialWork(source,tables,blobs){
 const target=source.finalBProduction?.sources?.[0];assert.ok(target);const revision=readRevision(tables,blobs,target.revisionId);assert.equal(revision.object_id,target.objectId);
 return {format:'serial',origin:'complete-original-page-browser',projectId:source.serial.projectId,branchId:source.serial.branchId,member:source.member,routeA:source.initialFixture.routeA,routeB:source.routeB,planId:source.planId,singlePlanId:source.singlePlanId,originalProduction:source.originalProduction,finalBProduction:source.finalBProduction,manualOutlineRevision:source.manualOutlineRevision,preservedHuman:source.preservedHuman,continuation:{objectId:target.objectId,revisionId:target.revisionId,text:revision.content.text}};
}

// This zero-Episode source is an explicit upstream service fixture. It supplies
// the second restore shape and is never presented as a browser-created work.
export async function makeShortFixture(directory,member){
 assert.equal(existsSync(directory),false);mkdirSync(join(directory,'library'),{recursive:true,mode:0o700});mkdirSync(join(directory,'private'),{mode:0o700});writeFileSync(join(directory,'private','synthetic-only.txt'),'Synthetic fixture; no account or native configuration.\n',{flag:'wx',mode:0o600});
 const root=join(directory,'library'),core=new Core(root,{members:[member],confirm:async(_view,challenge)=>challenge}),projectId=newId(),command=(type,payload)=>({projectId,commandId:newId(),type,expectedVersion:null,payload});core.execute(command('createProject',{name:'零 Episode 故事地图恢复 · 明确合成上游 fixture'}));const branchId=core.execute(command('createBranch',{name:'原故事',fromBranchId:null,expectedSourceVersion:null})).branchId;
 const app=createWorkspaceApplication({core,reviewHost:()=>core}),context=app.createContext({actorId:member.actorId,entries:new Map([[projectId,{projectId,branchId,actorId:member.actorId,members:[member],session:core.openReviewSession(projectId,member.actorId),actions}]])}),call=(method,input={})=>app.invoke(context,{version:'workbench/writing/v1',method,input:{projectId,...input}});
 try{
  const objectId=(await call('createDocument',{commandId:newId(),name:'零 Episode 原剧本',purpose:'script',episodeId:null})).objectId,text='# 雨后归来\n\n## 第1场 车站·清晨·外\n\n林晚把旧信交给姐姐。\n\n林晚：这次我会等你。\n\n姐姐：一起回家吧。\n',saved=await call('saveRevision',{commandId:newId(),objectId,expectedHead:null,text});await call('saveDraft',{commandId:newId(),objectId,branchId,baseRevisionId:saved.revisionId,expectedDraftVersion:0,text:text+'\n【A 人工未留版全文】\n'});
  const preview=await call('previewProduction',{title:'A 原准确制作来源',sources:[{objectId,revisionId:saved.revisionId}]});assert.equal(preview.inspection.ok,true);const originalProduction=await call('saveProduction',{commandId:newId(),previewHash:preview.previewHash,draft:preview.draft});
  const routeA=(await call('listStoryRoutes')).routes.find(r=>r.isDefault).routeId,a=await call('readStoryRoute',{routeId:routeA}),routeB=(await call('forkStoryRoute',{commandId:newId(),routeId:routeA,expectedVersion:a.version,expectedToken:a.token,name:'B 短片人工方向'})).routeId,b=await call('readStoryRoute',{routeId:routeB}),choice=b.documents.find(d=>d.objectId===objectId),direction=await call('ensureStoryDirection',{commandId:newId(),routeId:routeB,objectId,expectedDocumentVersion:choice.routeVersion}),doc=await call('readStoryDocument',{routeId:routeB,objectId,directionId:direction.branchId,revisionId:null}),draft=doc.directions.find(d=>d.branchId===direction.branchId).draft;
  const updated=await call('saveDraft',{commandId:newId(),objectId,branchId:direction.branchId,baseRevisionId:saved.revisionId,expectedDraftVersion:draft.version,text:text+'\n【B 人工短片正文，必须保留自己的版本】\n'}),retained=await call('retainVersion',{commandId:newId(),objectId,branchId:direction.branchId,expectedDraftVersion:updated.version,versionName:'B 短片人工定稿'}),current=(await call('readStoryRoute',{routeId:routeB})).documents.find(d=>d.objectId===objectId);
  const planned=await call('prepareStoryDraft',{commandId:newId(),routeId:routeB,objectId,expectedDocumentVersion:current.routeVersion,sourceRevisionId:retained.revisionId,instruction:'只准备未授权的短片另稿，不启动生成。',materials:[],range:null}),body=await call('readStoryRevision',{objectId,revisionId:retained.revisionId});
  assert.equal(core.query({projectId,type:'executionRuns'}).length,0);return {root,private:join(directory,'private'),work:{format:'short',origin:'synthetic-upstream-service-fixture-not-browser',projectId,branchId,member,routeA,routeB,planId:planned.planId,originalProduction,continuation:{objectId,revisionId:retained.revisionId,text:body.content.text}}};
 }finally{await app.close();}
}

function capture(root,work,records,deniedDirectories,out){
 const original=join(root,work.projectId),tables=facts(original),blobs=contentBytes(original),semantic=assertStoryRelations({tables,blobs,work,records}),expected={work,records,tables,blobs,semantic,originalA:originalA(tables,work),original:root,deniedDirectories:[...deniedDirectories,...deniedNativeDirectories]},expectedFile=join(out,work.format+'-expected.json'),backup=join(out,work.format+'-backup');
 writeJSON(expectedFile,expected);createBackup({root,projectId:work.projectId,destination:backup});assert.deepEqual(facts(original),tables,'backup leaves original facts unchanged');assert.deepEqual(contentBytes(original),blobs,'backup leaves original bodies unchanged');return {backup,expectedFile,expected};
}

async function runScenario(item,mode,out){
 const {backup,expectedFile,expected:e}=item,name=e.work.format+'-'+mode,denied=[e.original,...e.deniedDirectories],profile=`(version 1)(allow default)(deny network*)${[...new Set(denied)].map(p=>`(deny file-read* (subpath ${JSON.stringify(p)}))`).join('')}${mode==='localhost'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
 const result=await new Promise(resolve=>{const child=spawn('/usr/bin/sandbox-exec',['-p',profile,process.execPath,join(repo,'docs/evidence/u2/story-map-restore.mjs'),backup,join(out,name),expectedFile,mode],{cwd:repo,env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe']});let stdout='',stderr='',timedOut=false;const timer=setTimeout(()=>{timedOut=true;child.kill('SIGKILL');},120000);child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);child.once('error',error=>{clearTimeout(timer);resolve({code:null,stdout,stderr:stderr+error.stack,timedOut});});child.once('exit',(code,signal)=>{clearTimeout(timer);resolve({code,signal,stdout,stderr,timedOut});});});
 writeJSON(join(out,name+'.log.json'),result);assert.equal(result.code,0,result.stderr);assert.equal(result.timedOut,false);const details=JSON.parse(result.stdout.trim().split('\n').at(-1));assert.equal(details.ok,true);assert.equal(details.resourcesClosed,true);return details;
}

// Re-seal a deliberately corrupted copy so rejection proves the route relation
// check, rather than only an outer file checksum check.
function resealBackup(directory){
 const db=new DatabaseSync(join(directory,'metadata.sqlite'),{readOnly:true});let tables;try{tables=Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(({name})=>{const rows=db.prepare('SELECT * FROM "'+name.replaceAll('"','""')+'"').all().map(r=>({...r})).sort((a,b)=>canonical(a).localeCompare(canonical(b),'en'));return [name,{count:rows.length,sha256:hash(canonical(rows))}];}));}finally{db.close();}
 const manifest=JSON.parse(readFileSync(join(directory,'manifest.json')));manifest.tables=tables;manifest.files=manifest.files.map(file=>file.path==='metadata.sqlite'?{path:file.path,size:readFileSync(join(directory,file.path)).length,sha256:hash(readFileSync(join(directory,file.path)))}:file);const bytes=canonical(manifest);writeFileSync(join(directory,'manifest.json'),bytes);writeFileSync(join(directory,'COMPLETE'),hash(bytes)+'\n');
 assert.equal(readFileSync(join(directory,'COMPLETE'),'utf8'),hash(readFileSync(join(directory,'manifest.json')))+'\n');for(const file of [...manifest.files,...manifest.blobs]){const bytes=readFileSync(join(directory,file.path));assert.equal(bytes.length,file.size);assert.equal(hash(bytes),file.sha256);}return manifest;
}
export function negativeBackups(item,out){
 const results=[];for(const kind of ['missing-plan-association','selected-direction-rollback']){
  const directory=join(out,'negative-'+kind);cpSync(item.backup,directory,{recursive:true});const db=new DatabaseSync(join(directory,'metadata.sqlite'));try{
   if(kind==='missing-plan-association'){const removed=db.prepare('DELETE FROM story_route_plans WHERE plan_id=?').run(item.expected.work.planId);assert.equal(removed.changes,1);}
   else{const work=item.expected.work,choice=item.expected.tables.story_route_documents.find(d=>d.route_id===work.routeB&&item.expected.tables.story_route_directions.some(a=>a.route_id===work.routeB&&a.object_id===d.object_id&&a.branch_id!==d.branch_id)),other=choice&&item.expected.tables.story_route_directions.find(d=>d.route_id===work.routeB&&d.object_id===choice.object_id&&d.branch_id!==choice.branch_id);assert.ok(other,'need an earlier B-owned direction');db.prepare('UPDATE story_route_documents SET branch_id=? WHERE route_id=? AND object_id=?').run(other.branch_id,work.routeB,choice.object_id);}
  }finally{db.close();}
  resealBackup(directory);assert.throws(()=>assertStoryRelations({tables:facts(directory),blobs:contentBytes(directory),work:item.expected.work,records:item.expected.records}),/original link receipt|original selection receipt/,'independent original-receipt oracle must reject '+kind);
  const target=join(out,'negative-restore-'+kind),allowedErrors=kind==='missing-plan-association'?['CREATION_PLAN_RELATION_MISMATCH','BACKUP_STORY_RELATION_MISMATCH']:['BACKUP_STORY_RELATION_MISMATCH'];let rejection;assert.throws(()=>restoreBackup({backup:directory,destination:target}),error=>{rejection=error.code;return allowedErrors.includes(error.code);},'official restoration rejects forged relation '+kind);assert.equal(existsSync(target),false);results.push({kind,validOuterChecksums:true,independentOracleRejected:true,officialRestoreRejected:true,rejection,noDestinationCreated:true});
 }return results;
}

export function negativeExecutionEvidence(expected){
 const results=[];for(const kind of ['missing-late-delivery','resealed-wrong-late-text','wrong-late-dispatch-binding']){
  const evidence=structuredClone(expected),delivery=evidence.tables.execution_deliveries.find(d=>d.late===1);assert.ok(delivery,'browser includes a preserved late result');
  if(kind==='missing-late-delivery')evidence.tables.execution_deliveries=evidence.tables.execution_deliveries.filter(d=>d!==delivery);
  else if(kind==='resealed-wrong-late-text'){
   const bytes=Buffer.from(canonical({schema:'text/v1',text:'Forged synthetic late text, with a valid new digest.'})),digest=hash(bytes);evidence.blobs[digest]=bytes.toString('base64');delivery.content_hash=digest;
   for(const table of ['events','receipts']){const row=evidence.tables[table].find(r=>r.command_id===delivery.command_id),result=JSON.parse(row.result);result.contentHash=digest;row.result=canonical(result);}
  }else{const dispatch=evidence.tables.execution_dispatches.find(d=>d.attempt_id===delivery.attempt_id),request=JSON.parse(dispatch.request);request.binding.branchId=evidence.work.branchId;dispatch.request=canonical(request);}
  assert.throws(()=>assertStoryRelations(evidence),/original Attempt delivery|original output binding/,'independent execution oracle rejects '+kind);results.push({kind,independentOracleRejected:true});
 }return results;
}

export async function runRecovery(file,arg){
 const sourceFile=realpathSync(resolve(file));assert.ok(sourceFile.startsWith(join(repo,'tmp/u2/sm')+'/'),'synthetic story-map browser evidence only');const sourceBytes=readFileSync(sourceFile),source=JSON.parse(sourceBytes),sourceSha256=assertSource(source),out=resolve(arg);assert.ok(out.startsWith(outputParent+'/')&&!existsSync(out),'fresh tmp/u2/sm/recovery output directory required');
 const sourceRoot=realpathSync(join(source.workspace,'library')),sourceRun=realpathSync(dirname(sourceFile)),sourceWorkspace=realpathSync(source.workspace);assert.ok(sourceWorkspace.startsWith(sourceRun+'/'),'browser workspace belongs to its synthetic result');assert.ok(sourceRoot.startsWith(sourceWorkspace+'/'));mkdirSync(out,{recursive:true,mode:0o700});
 const report={schema:'story-map-recovery/v1',sourceResult:sourceFile,sourceResultSha256:hash(sourceBytes),sourceSha256,recoverySha256:Object.fromEntries(recoverySupport.map(file=>[join(repo,file),hash(readFileSync(join(repo,file)))])),sourceMode:source.mode,realModelCalls:0,realAccountReads:0,scenarios:[],negativeBackups:[]};
 try{
  const tables=facts(join(sourceRoot,source.serial.projectId)),blobs=contentBytes(join(sourceRoot,source.serial.projectId)),work=serialWork(source,tables,blobs),serial=capture(sourceRoot,work,source.records,[sourceRun,sourceWorkspace,realpathSync(join(sourceWorkspace,'private'))],out),short=await makeShortFixture(join(out,'short-source'),source.member),shortItem=capture(short.root,short.work,[],[realpathSync(join(out,'short-source')),realpathSync(short.private)],out);
  report.negativeExecutionEvidence=negativeExecutionEvidence(serial.expected);
  for(const item of [shortItem,serial])for(const mode of ['offline','localhost'])report.scenarios.push(await runScenario(item,mode,out));report.negativeBackups=negativeBackups(serial,out);
  assert.deepEqual(facts(join(sourceRoot,work.projectId)),serial.expected.tables);assert.deepEqual(contentBytes(join(sourceRoot,work.projectId)),serial.expected.blobs);report.originalBrowserSourceUnchanged=true;report.allNewStoryTables=storyTables;report.targetUnchanged=[...Object.entries(sourceSha256),...Object.entries(report.recoverySha256)].every(([f,digest])=>hash(readFileSync(f))===digest)&&hash(readFileSync(sourceFile))===report.sourceResultSha256;assert.equal(report.targetUnchanged,true,'source or evidence scripts changed during recovery');assert.equal(report.scenarios.length,4);report.ok=true;
 }catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};}
 writeJSON(join(out,'results.json'),report);return {...report,out};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length===3&&process.argv[2]==='--help')console.log('Usage: node docs/evidence/u2/story-map-recovery.mjs <successful-complete-story-map-browser-results.json> <fresh tmp/u2/sm/recovery/run>\nRuns short and serial restore under OS-denied network and localhost-only modes, then only explicit manual retain/review. Synthetic data only; source must be current, complete and closed.');
 else try{assert.equal(process.argv.length,4,'source result and fresh output directory required; use --help');const result=await runRecovery(...process.argv.slice(2));console.log(JSON.stringify({ok:result.ok,scenarios:result.scenarios,negativeBackups:result.negativeBackups,error:result.error?.message,out:result.out}));if(!result.ok)process.exitCode=1;}catch(error){console.error(error.stack);process.exitCode=1;}
}
