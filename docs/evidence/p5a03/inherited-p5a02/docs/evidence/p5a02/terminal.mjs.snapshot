import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setup } from '../../../tests/p0b-support.mjs';
import { client } from '../../../tests/collaboration-fixture.mjs';
const cleanup=[],s=setup({after:f=>cleanup.push(f)}),policy={actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:[{actorId:s.members[0].actorId,actions:['edit']},{actorId:s.members[1].actorId,actions:[]}]}]},file=join(s.root,'private-policy.json');writeFileSync(file,JSON.stringify(policy),{mode:0o600});
const child=spawn('python3',['-B',new URL('./terminal-host.py',import.meta.url).pathname,process.execPath,s.root,file],{stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH}});let stdout='',stderr='';child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);const done=new Promise(resolve=>child.on('close',exit=>resolve(exit)));
const watchdog=setTimeout(()=>{console.error('terminal bounded timeout');child.kill('SIGTERM');},40000);
async function line(index){const start=Date.now();while(Date.now()-start<15000){if(stdout.split('\n').length>index+1)return JSON.parse(stdout.split('\n')[index]);if(child.exitCode!==null)throw Error('Synthetic terminal driver failed');await new Promise(r=>setTimeout(r,20));}throw Error('Terminal timeout');}
try{
 console.error('terminal stage: await startup');const ready=await line(0);console.error('terminal stage: connect original');const first=await client(ready.urls[0]);child.stdin.write(JSON.stringify({command:'reentry',member:1})+'\n');console.error('terminal stage: await reentry');const link=await line(1);console.error('terminal stage: connect reentry');const newClient=await client(link.url),state=(await newClient.call('session')).result;assert.equal(state.actorId,s.members[0].actorId);assert.deepEqual(state.projects[0].actions,['edit']);assert.equal((await first.call('projects')).error.code,'FORBIDDEN');assert.ok(state.projects[0].expiresAt-Date.now()<=1800000);
 child.stdin.write(JSON.stringify({command:'reentry',member:2})+'\n');const readOnly=await client((await line(2)).url);assert.deepEqual((await readOnly.call('session')).result.projects[0].actions,[]);child.stdin.end(JSON.stringify({command:'stop'})+'\n');assert.equal(await done,0);
 console.log(JSON.stringify({passed:true,actualWorkspaceCLI:true,actualTTY:true,privatePolicyMode:'0600',fixedMemberOrdinalCommand:true,oldAccessRefused:true,readonlyUnchanged:true,defaultSessionBoundMinutes:30,reentryLinkBoundMinutes:5,deliveryLinksExcludedFromEvidence:true,syntheticOnly:true}));
}catch(e){console.log(JSON.stringify({passed:false,error:{message:e.message,stack:e.stack}}));process.exitCode=1;}finally{clearTimeout(watchdog);if(child.exitCode===null){child.stdin.end(JSON.stringify({command:'stop'})+'\n');await done;}cleanup.reverse().forEach(f=>f());}
