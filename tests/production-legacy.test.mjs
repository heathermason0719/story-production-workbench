import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Core,newId} from '../src/core.mjs';
import {createWritingService} from '../src/writing-service.mjs';
import {syntheticExecutor} from './production-generation-support.mjs';
import {createWorkspaceApplication} from '../src/workspace-application.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {dropStoryRouteSchema} from './schema-fixture.mjs';
const legacy=JSON.parse(readFileSync(new URL('./fixtures/production-legacy.json',import.meta.url))),parent=join(process.cwd(),'tmp/u2/p3c/tests');mkdirSync(parent,{recursive:true});
// The fixture was accepted and sanitized by the actual pre-change modules;
// tests need neither Git history nor a second implementation of the old parser.
for(const sample of legacy.cases)test('old '+(sample.generated?'v2 generated':'v1 manual')+' bracket-heading '+(sample.pending?'partial request resumes its original key':'completed proposal remains readable')+' and restores without reinterpretation',async t=>{
 const root=mkdtempSync(join(parent,'legacy-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const members=sample.members.map(m=>({...m,uid:process.getuid()})),core=new Core(root,{members,confirm:async(_v,c)=>c}),command=(type,payload)=>({projectId:sample.projectId,commandId:newId(),type,expectedVersion:null,payload});
 core.execute(command('createProject',{name:'旧规则合成恢复'}));
 const directory=join(root,sample.projectId),db=new DatabaseSync(join(directory,'metadata.sqlite'));db.exec('PRAGMA foreign_keys=OFF;BEGIN');
 try{db.exec(dropStoryRouteSchema+' PRAGMA user_version=22;');for(const table of Object.keys(sample.rows))db.prepare('DELETE FROM "'+table+'"').run();for(const [table,rows]of Object.entries(sample.rows))for(const row of rows){const fields=Object.keys(row);db.prepare('INSERT INTO "'+table+'" ('+fields.map(f=>'"'+f+'"').join(',')+') VALUES ('+fields.map(()=>'?').join(',')+')').run(...Object.values(row));}db.exec('COMMIT');}finally{db.close();}
 mkdirSync(join(directory,'blobs'),{recursive:true});for(const [hash,bytes]of Object.entries(sample.bytes))writeFileSync(join(directory,'blobs',hash),Buffer.from(bytes,'base64'));
 const before=facts(directory),bytes=contentBytes(directory),backup=join(root,'backup'),restored=join(root,'restored');createBackup({root,projectId:sample.projectId,destination:backup});restoreBackup({backup,destination:restored});assert.deepEqual(facts(join(restored,sample.projectId)),before);assert.deepEqual(contentBytes(join(restored,sample.projectId)),bytes);
 const restoredCore=new Core(restored,{members,confirm:async(_v,c)=>c}),session=restoredCore.openReviewSession(sample.projectId,members[0].actorId),entry={projectId:sample.projectId,branchId:sample.branchId,actorId:members[0].actorId,session,members,actions:['edit','organize','createWriting','controlAgent','executeAgent']},writing=createWritingService({core:restoredCore,runtime:{executor:syntheticExecutor},start:()=>{throw new Error('restore must not dispatch a model');}}),app=createWorkspaceApplication({core:restoredCore,writingService:writing,reviewHost:()=>restoredCore}),context=app.createContext({actorId:entry.actorId,entries:new Map([[sample.projectId,entry]])});t.after(async()=>{await writing.close();app.close();});
 const call=(method,input={})=>app.invoke(context,{version:'workbench/writing/v1',method,input:{projectId:sample.projectId,...input}});
 if(sample.pending&&!sample.generated)assert.equal((await call('readProductionState')).operations[0].commandId,sample.request.commandId);
 let saved;if(sample.generated){await call('recoverProductionGeneration',{commandId:sample.generationRequest.commandId});let status;for(let i=0;i<200;i++){status=await call('readProductionGeneration',{commandId:sample.generationRequest.commandId});if(status.status==='complete')break;await new Promise(r=>setTimeout(r,10));}assert.equal(status.status,'complete',JSON.stringify(status));saved=status.result;}else{saved=await call('saveProduction',sample.request);assert.deepEqual(await call('saveProduction',sample.request),saved);}assert.equal(saved.version,1);
 const read=await call('readProduction',saved);assert.equal(read.draft.shots.length,2);assert.ok(read.inspection.issues.some(i=>i.code==='EPISODE_BOUNDARY_MISMATCH'));assert.equal(read.sources[0].text,'【第1集】\n场景一：车站\n林晚：等雨停了再走。');
 const stable=facts(join(restored,sample.projectId));await assert.rejects(call('saveProduction',{...sample.request,commandId:newId()}),/PRODUCTION_DRAFT_INVALID/);assert.deepEqual(facts(join(restored,sample.projectId)),stable);
 createBackup({root:restored,projectId:sample.projectId,destination:join(root,'continued-backup')});
});
