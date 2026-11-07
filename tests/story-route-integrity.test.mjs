import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,cpSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import {setup} from './p0b-support.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {dropStoryRouteSchema,withoutStoryRouteFacts} from './schema-fixture.mjs';
import {Core,newId} from '../src/core.mjs';
import {canonical,hash} from '../src/contracts.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {createCreationService} from '../src/creation-service.mjs';
import {createStoryService} from '../src/story-service.mjs';
import {validateStoryRouteFacts} from '../src/story-routes.mjs';

const parent=resolve('tmp/u2/sm/unit');mkdirSync(parent,{recursive:true});
function fixture(t){
  const s=setup(t,parent),actorId=s.members[0].actorId,session=s.core.openReviewSession(s.projectId,actorId);
  const entry={projectId:s.projectId,branchId:s.branch,actorId,session,members:s.members,actions:['edit','organize','createWriting']};
  const edit=(type,payload)=>s.core.executeHumanRevision(s.command(type,payload),session);
  const story=(type,p={})=>s.core.queryForMember({projectId:s.projectId,type,homeBranchId:s.branch,...p},session);
  const routeEdit=(type,p)=>edit(type,{homeBranchId:s.branch,...p});
  const doc=name=>s.core.execute(s.command('createDocument',{name,purpose:'script',episodeId:null})).objectId;
  const fork=()=>{const a=story('storyRoute',{routeId:story('storyRoutes').routes[0].routeId});return routeEdit('forkStoryRoute',{routeId:a.routeId,expectedVersion:a.version,expectedToken:a.token,name:'B'});};
  const save=(planId,targets,version=0)=>edit('saveCreationPlan',{planId,branchId:s.branch,expectedPlanVersion:version,title:'合成安排',instruction:'测试范围',targets});
  const link=(routeId,planId,kind='arrangement',threadId=null)=>routeEdit('linkStoryPlan',{routeId,planId,kind,threadId});
  const stored=()=>facts(join(s.root,s.projectId));
  const database=()=>new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  const backup=name=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,name)});
  return {...s,session,entry,edit,story,routeEdit,doc,fork,save,link,stored,database,backup};
}
const target=(id,objectId,branchId,role='script')=>({id,objectId,branchId,episodeId:null,role,dependsOn:[],output:role!=='basis',instruction:'合成明确任务'});
function authorization(s,plan,objectId,revisionId,targetId,directionId=s.branch){
  const host=s.core.controlHost([{actorId:s.entry.actorId,actions:['override','authorize']}]);
  const control=(type,payload)=>host.execute(s.command(type,payload,{expectedVersion:s.query('projectControl').version}),s.session);
  const scope={branchId:s.branch,documentIds:[objectId],responsibility:'writing'},delegationScope={...scope,branchId:directionId},material={documentId:objectId,revisionId,descendants:false};
  control('setUserOverride',{text:'合成委派',scope:delegationScope,mode:'delegate',rule:{...delegationScope,materials:[material],actions:['readContext','execute','derive'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:revisionId});
  return ()=>control('authorizeProduction',{text:'合成授权',scope,controlHashes:[{documentId:objectId,controlHash:s.query('effectiveControl',{branchId:directionId,documentId:objectId,responsibility:'writing'}).controlHash}],executor:{id:'codex-cli',version:'synthetic',model:'synthetic'},materials:[material],expiresAt:null,limits:{maxCalls:1,maxConcurrent:1,maxInputBytes:8192,maxOutputBytes:8192,maxAmount:null},derivation:'within-scope',creation:{schema:'creation-authorization/v1',planVersionId:plan.planVersionId,targetIds:[targetId],starts:[{targetId,revisionId}],bindingIds:[]}});
}

test('trusted control cannot turn a B plan shared A basis into a generation target',t=>{
  const s=fixture(t),objectId=s.doc('A 依据'),source=s.revision(objectId,'A 的准确保存稿'),outputId=s.doc('B 输出'),b=s.fork();
  const direction=s.routeEdit('ensureStoryDirection',{routeId:b.routeId,objectId:outputId,expectedDocumentVersion:1});
  const planId=newId();s.link(b.routeId,planId);const plan=s.save(planId,[target('basis',objectId,s.branch,'basis'),target('output',outputId,direction.branchId)]);
  assert.throws(authorization(s,plan,objectId,source.revisionId,'basis'),/CREATION_SCOPE_MISMATCH/);
  assert.equal(s.query('projectControl').authorizations.length,0);assert.equal(s.query('revisions',{objectId}).length,1);
});

test('independent backup rejects a story-linked authorization whose frozen target was forged into a readonly basis',t=>{
  const s=fixture(t),objectId=s.doc('原可写稿'),r=s.revision(objectId,'准确授权起点'),other=s.doc('另一输出'),planId=newId();s.link(s.story('storyRoutes').routes[0].routeId,planId);const plan=s.save(planId,[target('first',objectId,s.branch),target('other',other,s.branch)]);
  authorization(s,plan,objectId,r.revisionId,'first')();s.backup('valid-authority');
  const db=s.database();try{
    const row=db.prepare('SELECT payload FROM creation_plan_versions WHERE id=?').get(plan.planVersionId),p=JSON.parse(row.payload);p.targets[0].role='basis';p.targets[0].output=false;
    const triggers=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name='creation_plan_versions'").all();for(const x of triggers)db.exec('DROP TRIGGER "'+x.name+'"');
    db.prepare('UPDATE creation_plan_versions SET payload=?,payload_hash=? WHERE id=?').run(canonical(p),hash(canonical(p)),plan.planVersionId);for(const x of triggers)db.exec(x.sql);
  }finally{db.close();}
  assert.throws(()=>s.backup('forged-authority'),/CREATION_PLAN_RELATION_MISMATCH|BACKUP_STORY_RELATION_MISMATCH/);
});

// Frozen package bytes were produced and accepted by the actual recorded v22
// baseline, not reconstructed with current validators or current plan semantics.
function legacyBasisPackage(t){
  const sample=JSON.parse(readFileSync(new URL('./fixtures/story-legacy-basis.json',import.meta.url))),root=mkdtempSync(join(parent,'legacy-basis-')),backup=join(root,'original-backup');t.after(()=>rmSync(root,{recursive:true,force:true}));
  for(const file of sample.files){const bytes=gunzipSync(Buffer.from(file.data,'base64'));assert.equal(hash(bytes),file.sha256);const path=join(backup,file.path);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes);}
  assert.equal(JSON.parse(readFileSync(join(backup,'manifest.json'))).schemaVersion,22);
  return {sample,root,backup};
}
function readLegacyBasisAfterMigration(sample,root,directory){
  const core=new Core(root);core.query({projectId:sample.projectId,type:'project'});
  const migrated=facts(directory),bytes=contentBytes(directory);
  assert.deepEqual(migrated.story_route_plans,[],'migration does not silently relink an old arrangement');
  assert.equal(JSON.parse(migrated.creation_plan_versions.find(v=>v.id===sample.planVersionId).payload).targets.find(t=>t.id==='basis').role,'basis');
  assert.deepEqual(core.agentTools(sample.agentBinding,sample.policy).call({tool:'readContext',arguments:{}}),sample.context,'original authorization continues through the actual context guard');
  assert.deepEqual(facts(directory),migrated);assert.deepEqual(contentBytes(directory),bytes);
  assert.equal(core.query({projectId:sample.projectId,type:'executionRuns'}).length,0);
  return {migrated,bytes};
}

test('a real baseline v22 basis authorization restores, migrates and exports again under its original unlinked contract',t=>{
  const {sample,root,backup}=legacyBasisPackage(t),original=facts(backup),bytes=contentBytes(backup),destination=join(root,'restored');
  const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),original);assert.deepEqual(contentBytes(restored.projectDirectory),bytes);
  const {migrated}=readLegacyBasisAfterMigration(sample,destination,restored.projectDirectory);assert.deepEqual(withoutStoryRouteFacts(migrated),original);
  const exported=join(root,'after-migration');assert.equal(createBackup({root:destination,projectId:sample.projectId,destination:exported}).schemaVersion,23);
  const second=restoreBackup({backup:exported,destination:join(root,'restored-again')});assert.deepEqual(facts(second.projectDirectory),migrated);assert.deepEqual(contentBytes(second.projectDirectory),bytes);
});

test('native migration preserves actual context reads for an already accepted unlinked v22 basis authorization',t=>{
  const {sample,root,backup}=legacyBasisPackage(t),nativeRoot=join(root,'native'),directory=join(nativeRoot,sample.projectId),original=facts(backup);mkdirSync(directory,{recursive:true});
  cpSync(join(backup,'metadata.sqlite'),join(directory,'metadata.sqlite'));cpSync(join(backup,'blobs'),join(directory,'blobs'),{recursive:true});
  const {migrated}=readLegacyBasisAfterMigration(sample,nativeRoot,directory);assert.deepEqual(withoutStoryRouteFacts(migrated),original);
});

test('unlinked core plans cannot write a nondefault route direction, including later plan versions',t=>{
  const s=fixture(t),objectId=s.doc('路线稿'),b=s.fork(),direction=s.routeEdit('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:1}),planId=newId();
  assert.throws(()=>s.save(planId,[target('write',objectId,direction.branchId)]),/STORY_PLAN_TARGET_MISMATCH/);
  assert.equal(s.query('creationPlans',{branchId:s.branch}).length,0);
  s.save(planId,[target('write',objectId,s.branch)]);
  assert.throws(()=>s.save(planId,[target('write',objectId,direction.branchId)],1),/STORY_PLAN_TARGET_MISMATCH/);
  assert.equal(s.query('creationPlan',{planId}).version,1);s.backup('unlinked-legacy');
});

test('route ownership must be reserved before the first plan version and cannot be added after it exists',t=>{
  const s=fixture(t),objectId=s.doc('旧安排'),planId=newId();s.save(planId,[target('write',objectId,s.branch)]);
  assert.throws(()=>s.link(s.story('storyRoutes').routes[0].routeId,planId),/STORY_PLAN_MISMATCH/);
  assert.throws(()=>s.link(s.fork().routeId,planId),/STORY_PLAN_MISMATCH/);
  assert.equal(s.story('storyPlan',{planId}),null);s.backup('legacy-not-reassociated');
});

function routeFacts(t){
  const s=fixture(t),objectId=s.doc('原稿'),r=s.revision(objectId,'已保存原稿'),b=s.fork();
  const first=s.routeEdit('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:1});
  const second=s.routeEdit('selectStoryRevision',{routeId:b.routeId,objectId,revisionId:r.revisionId,expectedDocumentVersion:2,carryReferences:true});
  const planId=newId();s.link(b.routeId,planId);s.save(planId,[target('write',objectId,second.branchId)]);
  s.routeEdit('renameStoryRoute',{routeId:b.routeId,expectedVersion:3,name:'B 改名'});
  return {...s,objectId,r,b,first,second,planId};
}
for(const [label,mutate] of [
  ['deleted plan association',(r,s)=>{r.story_route_plans=r.story_route_plans.filter(x=>x.plan_id!==s.planId);}],
  ['deleted manuscript association',(r,s)=>{r.story_route_documents=r.story_route_documents.filter(x=>x.route_id!==s.b.routeId||x.object_id!==s.objectId);}],
  ['deleted historical direction',(r,s)=>{r.story_route_directions=r.story_route_directions.filter(x=>x.branch_id!==s.first.branchId);}],
  ['rewound branch choice',(r,s)=>{r.story_route_documents.find(x=>x.route_id===s.b.routeId).branch_id=s.first.branchId;}],
  ['rewound document version',(r,s)=>{r.story_route_documents.find(x=>x.route_id===s.b.routeId).version=2;}],
  ['rewound route name',(r,s)=>{r.story_routes.find(x=>x.id===s.b.routeId).name='B';}],
  ['rewound route version',(r,s)=>{r.story_routes.find(x=>x.id===s.b.routeId).version=3;}],
  ['changed plan kind',(r,s)=>{r.story_route_plans.find(x=>x.plan_id===s.planId).kind='single';}],
])test('independent story backup rejects '+label,t=>{
  const s=routeFacts(t),original=s.stored(),forged=structuredClone(original);validateStoryRouteFacts(original,s.projectId);mutate(forged,s);
  assert.throws(()=>validateStoryRouteFacts(forged,s.projectId),/BACKUP_STORY_RELATION_MISMATCH/);assert.deepEqual(s.stored(),original,'validation never repairs live facts');
});

test('backup creation rejects erased route ownership while original events and receipts remain',t=>{
  const s=routeFacts(t);s.backup('valid-links');const db=s.database();try{db.prepare('DELETE FROM story_route_plans WHERE plan_id=?').run(s.planId);}finally{db.close();}
  assert.throws(()=>s.backup('erased-links'),/BACKUP_STORY_RELATION_MISMATCH/);
});

test('story service rejects branch overrides and preserves the trusted entry branch',async t=>{
  const s=fixture(t),other=s.core.execute(s.command('createBranch',{name:'其他入口',fromBranchId:s.branch,expectedSourceVersion:s.query('branch',{branchId:s.branch}).version})).branchId;
  const r=s.story('storyRoutes',{homeBranchId:other}).routes[0],service=createStoryService({core:s.core,creation:createCreationService({core:s.core})}),before=s.stored();
  await assert.rejects(()=>service.invoke('renameStoryRoute',{projectId:s.projectId,homeBranchId:other,routeId:r.routeId,commandId:newId(),expectedVersion:1,name:'越界改名'},s.entry),/INVALID_/);
  await assert.rejects(()=>service.invoke('readStoryRoute',{projectId:s.projectId,homeBranchId:other,routeId:r.routeId},s.entry),/INVALID_/);
  await assert.rejects(()=>service.invoke('listStoryRoutes',{projectId:s.projectId,branchId:other},s.entry),/INVALID_/);
  assert.deepEqual(s.stored(),before);
});

test('default history exposes legacy member drafts and explicit resume adds ownership without losing other directions',t=>{
  const s=fixture(t),objectId=s.doc('旧稿'),r=s.revision(objectId,'原保存稿'),a=s.story('storyRoutes').routes[0];
  const legacy=s.edit('createDirection',{homeBranchId:s.branch,objectId,sourceRevisionId:r.revisionId,name:'旧写法'});
  s.edit('saveDraft',{homeBranchId:s.branch,branchId:legacy.branchId,objectId,baseRevisionId:r.revisionId,expectedDraftVersion:1,text:'旧写法尚未留版的正文'});
  const b=s.fork(),bDirection=s.routeEdit('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:1}),before=s.stored(),bytes=contentBytes(join(s.root,s.projectId));
  const history=s.story('storyHistory',{routeId:a.routeId,objectId,offset:0,limit:20});assert.ok(history.directions.some(d=>d.branchId===legacy.branchId&&d.hasDraft&&d.draftVersion===2));assert.ok(!history.directions.some(d=>d.branchId===bDirection.branchId));assert.equal(JSON.stringify(history).includes('尚未留版的正文'),false);
  const second=s.core.openReviewSession(s.projectId,s.members[1].actorId),other=s.core.queryForMember({projectId:s.projectId,type:'storyHistory',homeBranchId:s.branch,routeId:a.routeId,objectId,offset:0,limit:20},second);assert.equal(other.directions.find(d=>d.branchId===legacy.branchId).hasDraft,false);
  const afterRead=s.stored();assert.deepEqual(afterRead.story_route_directions,before.story_route_directions);
  const result=s.routeEdit('resumeStoryDirection',{routeId:a.routeId,objectId,branchId:legacy.branchId,expectedDocumentVersion:1});assert.equal(result.branchId,legacy.branchId);
  const selected=s.story('storyDocument',{routeId:a.routeId,objectId,directionId:null,revisionId:null});assert.equal(selected.directions.find(d=>d.branchId===legacy.branchId).draft.text,'旧写法尚未留版的正文');
  assert.throws(()=>s.routeEdit('resumeStoryDirection',{routeId:a.routeId,objectId,branchId:bDirection.branchId,expectedDocumentVersion:2}),/STORY_DIRECTION_MISMATCH/);
  assert.deepEqual(s.stored().working_drafts,before.working_drafts);assert.deepEqual(contentBytes(join(s.root,s.projectId)),bytes);
  const stored=s.stored();s.backup('legacy-resume');const restored=restoreBackup({backup:join(s.root,'legacy-resume'),destination:join(s.root,'restored')});assert.deepEqual(facts(restored.projectDirectory),stored);
});

test('eventless migration defaults retain legacy directions and accept later normal documents',t=>{
  const s=fixture(t),objectId=s.doc('迁移旧稿'),r=s.revision(objectId,'旧版原文'),legacy=s.edit('createDirection',{homeBranchId:s.branch,objectId,sourceRevisionId:r.revisionId,name:'迁移写法'});
  const db=s.database();try{db.exec(dropStoryRouteSchema+' PRAGMA user_version=22;');}finally{db.close();}
  const a=s.story('storyRoutes').routes[0];assert.ok(s.story('storyHistory',{routeId:a.routeId,objectId,offset:0,limit:20}).directions.some(d=>d.branchId===legacy.branchId));
  const later=s.doc('迁移后普通文稿');assert.ok(s.story('storyRoute',{routeId:a.routeId}).documents.some(d=>d.objectId===later));s.backup('migration-defaults');
});

test('older story receipts without enriched fields still bind the original plan kind and attached revision',t=>{
  const s=fixture(t),b=s.fork(),objectId=s.doc('分岔后稿件'),first=s.revision(objectId,'最初准确稿'),latest=s.revision(objectId,'后来的准确稿',[first.revisionId]);
  s.routeEdit('attachStoryDocument',{routeId:b.routeId,objectId,revisionId:first.revisionId,expectedVersion:1});
  s.routeEdit('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:1});
  const selected=s.routeEdit('selectStoryRevision',{routeId:b.routeId,objectId,revisionId:latest.revisionId,expectedDocumentVersion:2,carryReferences:false}),planId=newId();s.link(b.routeId,planId);s.save(planId,[target('write',objectId,selected.branchId)]);
  const legacy=s.stored();for(const e of legacy.events.filter(e=>['attachStoryDocument','linkStoryPlan'].includes(e.type))){const value=JSON.parse(e.result);if(e.type==='attachStoryDocument')delete value.revisionId;else{delete value.kind;delete value.threadId;}e.result=JSON.stringify(value);legacy.receipts.find(r=>r.command_id===e.command_id).result=e.result;}
  const unchanged=structuredClone(legacy);validateStoryRouteFacts(legacy,s.projectId);assert.deepEqual(legacy,unchanged);
  legacy.story_route_plans.find(x=>x.plan_id===planId).kind='single';assert.throws(()=>validateStoryRouteFacts(legacy,s.projectId),/BACKUP_STORY_RELATION_MISMATCH/);
});

test('a later ordinary import adds the default home direction without replacing an explicitly selected story manuscript',t=>{
  const s=fixture(t),a=s.story('storyRoutes').routes[0],created=s.routeEdit('createStoryDocument',{routeId:a.routeId,name:'地图中创建的稿',purpose:'script',episodeId:null}),direction=s.routeEdit('ensureStoryDirection',{routeId:a.routeId,objectId:created.objectId,expectedDocumentVersion:1});
  const source={namespace:newId(),sourceProject:'旧作品',sourceSnapshot:'一次明确导入',format:'writer-text',files:[{sourceKey:'one',path:'旧稿.md',content:'明确导入的正文',documentKey:'old-script',version:1,episodeNumber:null}]};
  s.core.execute(s.command('importLegacy',{branchId:s.branch,source,expectedPlanHash:s.query('dryRunImport',{branchId:s.branch,source}).planHash}));
  const selected=s.story('storyRoute',{routeId:a.routeId}).documents.find(d=>d.objectId===created.objectId);assert.equal(selected.branchId,direction.branchId);assert.equal(selected.routeVersion,2);
  assert.ok(s.story('storyHistory',{routeId:a.routeId,objectId:created.objectId,offset:0,limit:10}).directions.some(d=>d.branchId===s.branch));s.backup('later-legacy-import');
});

test('unlinked basis compatibility cannot authorize a nondefault story direction',t=>{
  const s=fixture(t),objectId=s.doc('A 与 B 共享原稿'),r=s.revision(objectId,'最初准确稿'),other=s.doc('另一个输出'),b=s.fork(),direction=s.routeEdit('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:1});
  const plan=s.save(newId(),[target('basis',objectId,direction.branchId,'basis'),target('output',other,s.branch)]);
  assert.throws(authorization(s,plan,objectId,r.revisionId,'basis',direction.branchId),/CREATION_SCOPE_MISMATCH/);assert.equal(s.query('projectControl').authorizations.length,0);
});

test('backup rejects an unlinked basis authorization whose target was forged into B ownership',t=>{
  const s=fixture(t),objectId=s.doc('旧授权稿件'),r=s.revision(objectId,'旧合同准确原稿'),other=s.doc('另一个输出'),b=s.fork(),direction=s.routeEdit('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:1});
  const plan=s.save(newId(),[target('basis',objectId,s.branch,'basis'),target('output',other,s.branch)]);authorization(s,plan,objectId,r.revisionId,'basis')();s.backup('valid-unlinked-authority');
  const db=s.database();try{
    const p=JSON.parse(db.prepare('SELECT payload FROM creation_plan_versions WHERE id=?').get(plan.planVersionId).payload);p.targets[0].branchId=direction.branchId;
    const triggers=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name='creation_plan_versions'").all();for(const x of triggers)db.exec('DROP TRIGGER "'+x.name+'"');
    db.prepare('UPDATE creation_plan_versions SET payload=?,payload_hash=? WHERE id=?').run(canonical(p),hash(canonical(p)),plan.planVersionId);for(const x of triggers)db.exec(x.sql);
  }finally{db.close();}
  assert.throws(()=>s.backup('forged-unlinked-authority'),/CREATION_PLAN_RELATION_MISMATCH|BACKUP_STORY_RELATION_MISMATCH/);
});
