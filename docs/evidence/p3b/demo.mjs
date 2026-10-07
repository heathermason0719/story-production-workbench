import assert from 'node:assert/strict';
import { mkdtempSync,realpathSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { avFixture } from '../../../tests/av-fixture.mjs';
import { richFixture,facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { client } from '../../../tests/collaboration-fixture.mjs';
import { newId } from '../../../src/core.mjs';
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p3b-recovery-'))),cleanup=[],scenarios=[];
try{for(const serial of [false,true]){
 const s=avFixture({after:f=>cleanup.push(f)},serial);await richFixture(s);const plan=s.create(),other=s.create('另一方案'),proposal=s.proposal(),v=s.save(plan.objectId,proposal);s.save(other.objectId,s.proposal(s.otherAppearance,s.otherVoice));await s.adopt(plan.objectId,v.revisionId,s.branch,0,'retain');
 const policy={actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map(m=>({actorId:m.actorId,actions:['edit','approveRevision','adoptRevision','controlAgent','executeAgent']}))}]};
 const host=await startWorkspace({root:s.root,policy});try{const c=await client(host.url),control=()=>s.query('projectControl').version;
 assert.equal((await c.call('av-delegate',{projectId:s.projectId,objectId:plan.objectId,commandId:newId(),expectedVersion:control(),revisionId:v.revisionId,direction:'合成视听提案'})).ok,true);
 const a=await c.call('av-authorize',{projectId:s.projectId,objectId:plan.objectId,commandId:newId(),expectedVersion:control(),revisionId:v.revisionId});assert.equal(a.ok,true);
 assert.equal((await c.call('av-start',{projectId:s.projectId,objectId:plan.objectId,commandId:newId(),authorizationId:a.result.id,revisionId:v.revisionId})).ok,true);
 for(let i=0;i<100&&s.query('executionRuns')[0]?.status!=='completed';i++)await new Promise(r=>setTimeout(r,40));assert.equal(s.query('executionRuns')[0].status,'completed');
 }finally{await host.close();}
 const view=s.plan(plan.objectId),directory=join(s.root,s.projectId),queries=[{type:'avPlans',branchId:s.branch},{type:'avImpact',revisionId:s.voice.revisionId},{type:'projectControl'},...s.query('executionRuns').map(r=>({type:'executionRun',runId:r.runId}))].map(q=>({query:{projectId:s.projectId,...q},result:s.query(q.type,Object.fromEntries(Object.entries(q).filter(([k])=>k!=='type')))}));
 const e={projectId:s.projectId,planId:plan.objectId,branchId:s.branch,head:view.state.head,selection:view.state.selection,selectionVersion:view.state.selectionVersion,proposal:view.versions.find(v=>v.revisionId===view.state.head).proposal,policy,tables:facts(directory),blobs:contentBytes(directory),queries};
 const file=join(parent,serial+'-expected.json'),backup=join(parent,serial+'-backup');writeFileSync(file,JSON.stringify(e));createBackup({root:s.root,projectId:s.projectId,destination:backup});
 for(const mode of ['offline','workspace']){const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))${mode==='workspace'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
 const args=['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(parent,serial+'-'+mode),realpathSync(directory),file,mode],r=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:16*1024*1024});scenarios.push({serial,mode,command:['sandbox-exec',...args],exitCode:r.status,stdout:r.stdout,stderr:r.stderr});assert.equal(r.status,0,JSON.stringify(scenarios.at(-1)));}
 assert.deepEqual(facts(directory),e.tables);assert.deepEqual(contentBytes(directory),e.blobs);
}console.log(JSON.stringify({passed:true,scenarios},null,2));}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}finally{cleanup.reverse().forEach(f=>f());rmSync(parent,{recursive:true,force:true});}
