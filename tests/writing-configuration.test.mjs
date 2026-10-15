import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {hash,newId} from '../src/contracts.mjs';
import {createWritingConfiguration,normalizeWritingModels} from '../src/writing-configuration.mjs';
import {prepareWritingCodex,writingClientIdentity} from '../src/writing-codex.mjs';
import {validateExecutor,matchWritingProvenance} from '../src/executor-identity.mjs';
import {createWritingService} from '../src/writing-service.mjs';
import {setup} from './p0b-support.mjs';
import {controlledCreator} from '../src/controlled-creator.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {Core} from '../src/core.mjs';

const model=(id,efforts=['low','high'],extra={})=>({model:id,displayName:id,hidden:false,supportedReasoningEfforts:efforts.map(reasoningEffort=>({reasoningEffort})),defaultReasoningEffort:efforts[0],inputModalities:['text'],...extra});
function configurationFixture(t){
 const root=mkdtempSync(join(tmpdir(),'writing-config-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const accounts=['main','alt'].map(id=>{const home=join(root,id),bin=join(home,'packages/app-server-daemon/releases/0.999.1-test/bin');mkdirSync(bin,{recursive:true});writeFileSync(join(bin,'codex'),id+'-binary');writeFileSync(join(bin,'codex-code-mode-host'),id+'-host');writeFileSync(join(home,'auth.json'),JSON.stringify({auth_mode:'chatgpt',tokens:{account_id:'synthetic-'+id}}));writeFileSync(join(home,'installation_id'),newId(),{mode:0o644});symlinkSync(join(bin,'..'),join(home,'packages/app-server-daemon/current'));return {id,label:id,codexHome:home};});
 const rows=[model('catalog-text'),model('catalog-small',['medium']),model('hidden',['high'],{hidden:true}),model('image-only',['low'],{inputModalities:['image']})];
 const probeCli=executable=>({executable,version:'0.999.1',executableHash:hash(readFileSync(executable)),codeModeHostHash:hash(readFileSync(join(executable,'../codex-code-mode-host')))});
 const registry=createWritingConfiguration({stagingRoot:join(root,'stage'),accounts,probeCli,discover:async()=>rows});
 return {root,accounts,rows,registry};
}
const selection=(a,m=a.models[0],effort=m.defaultEffort)=>({accountId:a.id,accountHash:a.accountHash,cliVersion:a.cliVersion,executableHash:a.executableHash,codeModeHostHash:a.codeModeHostHash,model:m.model,reasoningEffort:effort});

test('catalog preserves account-specific capabilities, filters hidden/non-text, and rejects invalid defaults and duplicate models',async t=>{
 const s=configurationFixture(t),accounts=await s.registry.catalog();assert.ok(accounts.every(a=>a.available),JSON.stringify(accounts));
 assert.deepEqual(accounts[1].models.map(m=>m.model),['catalog-text','catalog-small']);assert.notEqual(accounts[0].accountHash,accounts[1].accountHash);
 const selected=selection(accounts[1]),runtime=await s.registry.resolve(selected);assert.equal(runtime.codexHome,s.accounts[1].codexHome);assert.equal(runtime.executor.configuration.accountHash,accounts[1].accountHash);
 await assert.rejects(()=>s.registry.resolve({...selected,reasoningEffort:'ultra'}),/WRITING_MODEL_CONFIGURATION_UNAVAILABLE/);
 await assert.rejects(()=>s.registry.resolve({...selected,model:'hidden'}),/WRITING_MODEL_CONFIGURATION_UNAVAILABLE/);
 await assert.rejects(()=>s.registry.resolve({...selected,accountId:'arbitrary-path'}),/WRITING_ACCOUNT_NOT_AVAILABLE/);
 for(const rows of [[model('x',[],{defaultReasoningEffort:'max'})],[model('x'),model('x')]])assert.throws(()=>normalizeWritingModels(rows),/WRITING_CATALOG_INVALID/);
});
test('a newer incompatible installation does not hide the compatible CLI for either account',async t=>{
 const s=configurationFixture(t),home=s.accounts[1].codexHome,bin=join(home,'packages/app-server-daemon/releases/0.999.2-test/bin');mkdirSync(bin,{recursive:true});writeFileSync(join(bin,'codex'),'incompatible');
 const checked=[],registry=createWritingConfiguration({stagingRoot:join(s.root,'new-stage'),accounts:s.accounts,discover:async()=>s.rows,probeCli:executable=>{checked.push(executable);if(executable.includes('0.999.2'))throw Error('unsupported');return {executable,version:'0.999.1',executableHash:hash(readFileSync(executable)),codeModeHostHash:hash(readFileSync(join(executable,'../codex-code-mode-host')))};}});
 const accounts=await registry.catalog();assert.ok(accounts.every(a=>a.available));assert.ok(accounts.every(a=>a.cliVersion==='0.999.1'));assert.ok(checked.some(p=>p.includes('0.999.2'))&&checked.some(p=>p.includes('0.999.1')));
});
test('resolution fences account replacement, CLI replacement and tool-host replacement; no fallback',async t=>{
 const s=configurationFixture(t),a=(await s.registry.catalog())[1],pick=selection(a);
 const auth=join(s.accounts[1].codexHome,'auth.json'),original=readFileSync(auth);writeFileSync(auth,JSON.stringify({auth_mode:'chatgpt',tokens:{account_id:'changed'}}));
 await assert.rejects(()=>s.registry.resolve(pick),/WRITING_ACCOUNT_CHANGED/);writeFileSync(auth,original);
 const r=await s.registry.resolve(pick);writeFileSync(join(r.probe.executable,'../codex-code-mode-host'),'changed');
 await assert.rejects(()=>s.registry.resolve(pick),/WRITING_CLI_CHANGED/);
 assert.throws(()=>validateExecutor({...r.executor,configuration:{...r.executor.configuration,root:'/tmp'}}),/INVALID_EXECUTOR_CONFIGURATION/);
 assert.throws(()=>matchWritingProvenance({configuration:{...r.executor.configuration,reasoningEffort:'high'}},r.executor),/EXECUTOR_PROVENANCE_MISMATCH/);
});
test('prepared client references only chosen auth, fixes CODEX_HOME and launch configuration, and checks client banner',async t=>{
 const s=configurationFixture(t),a=(await s.registry.catalog())[1],runtime=await s.registry.resolve(selection(a));
 const p=prepareWritingCodex({...runtime,bridge:{url:'http://127.0.0.1:1234/mcp',secret:'synthetic'}});
 const profile=readFileSync(p.profilePath,'utf8');assert.ok(profile.includes(join(s.accounts[1].codexHome,'auth.json')));assert.ok(!profile.includes(join(s.accounts[0].codexHome,'auth.json')));
 assert.equal(readFileSync(join(p.env.CODEX_HOME,'auth.json'),'utf8'),readFileSync(join(runtime.codexHome,'auth.json'),'utf8'));
 assert.ok(p.args.includes('--ignore-user-config'));assert.equal(p.config.model_reasoning_effort,'low');
 const banner=`OpenAI Codex v${p.version}\n--------\nmodel: ${p.model}\nprovider: openai\nreasoning effort: low\nsession id: synthetic-client\n--------\n`;
 assert.equal(writingClientIdentity(banner,p).accountHash,a.accountHash);assert.throws(()=>writingClientIdentity(banner.replace('effort: low','effort: high'),p),/WRITING_CLIENT_IDENTITY_MISMATCH/);
});

test('prepared task, in-flight selection change, same-key retry, restart, durable provenance and restored authorization preserve original configuration',async t=>{
 const c=configurationFixture(t),s=setup(t),accounts=await c.registry.catalog(),one=selection(accounts[0]),two=selection(accounts[1],accounts[1].models[0],'high');
 const session=s.core.openReviewSession(s.projectId,s.members[0].actorId),e={actorId:s.members[0].actorId,projectId:s.projectId,branchId:s.branch,session,actions:['controlAgent','executeAgent']};
 const idea=s.core.execute(s.command('createDocument',{name:'合成想法',purpose:'intent',episodeId:null}));
 const rev=s.core.executeHumanRevision(s.command('createRevision',{objectId:idea.objectId,branchId:s.branch,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:'合成材料'},inputs:[]}),session);
 const target=s.core.execute(s.command('createDocument',{name:'合成大纲',purpose:'outline',episodeId:null}));
 const p={projectId:s.projectId,objectId:target.objectId,commandId:newId(),expectedHead:null,expectedControlVersion:0,instruction:'写合成短文',materials:[{documentId:idea.objectId,revisionId:rev.revisionId,descendants:false}],maxCalls:1,expiresAt:Date.now()+3600000,selection:one};
 let launched,finish;
 const start=async args=>{launched=args.runtime;const host=s.core.controlledExecutionHost(args.policy),workerId='synthetic-dynamic',run=host.execute({projectId:s.projectId,commandId:args.commandId,type:'createExecutionRun',expectedVersion:null,payload:{responsibility:'writing',binding:args.binding,maxIterations:1,maxAttempts:1}}),attempt=host.execute(s.command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));host.submit(s.command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
  const provenance={executorId:'codex-cli',adapterVersion:'synthetic',cliVersion:args.policy.executor.version,model:args.policy.executor.model,sessionId:'synthetic',configuration:args.policy.executor.configuration};
  assert.throws(()=>controlledCreator({core:s.core,projectId:s.projectId,policy:args.policy,runId:run.runId,...attempt,workerId,provenance:{...provenance,configuration:{...provenance.configuration,accountHash:two.accountHash}}}),/EXECUTOR_PROVENANCE_MISMATCH/);
  const port=controlledCreator({core:s.core,projectId:s.projectId,policy:args.policy,runId:run.runId,...attempt,workerId,provenance});
  return {completion:new Promise(resolve=>{finish=async()=>{const ctx=await port.call({tool:'readContext',arguments:{}});const result=await port.call({tool:'submitCandidate',arguments:{requestId:ctx.requestId,output:{schema:'text/v1',text:'合成动态交稿'},sources:ctx.sources}});resolve(result);return result;};}),cancel:()=>{}};
 };
 let service=createWritingService({core:s.core,runtime:c.registry,start});
 const created=await service.invoke('prepareWriting',p,e);await service.close();service=createWritingService({core:s.core,runtime:c.registry,start});t.after(()=>service.close());
 await c.registry.resolve(two);assert.deepEqual(await service.invoke('prepareWriting',p,e),{...created,replayed:true});
 await assert.rejects(()=>service.invoke('prepareWriting',{...p,selection:two},e),/IDEMPOTENCY_CONFLICT/);
 await service.invoke('startWriting',{projectId:s.projectId,objectId:target.objectId,runId:created.runId},e);assert.equal(launched.accountHash,one.accountHash);assert.equal(launched.reasoningEffort,one.reasoningEffort);
 await c.registry.resolve(two);const received=await finish();await new Promise(r=>setImmediate(r));
 const run=s.query('executionRun',{runId:created.runId}),configuration=run.workItems[0].attempts[0].runtime.delivery.provenance.configuration;
 assert.equal(configuration.accountHash,one.accountHash);assert.equal(configuration.reasoningEffort,one.reasoningEffort);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:target.objectId}).selection,null);
 assert.equal((await service.invoke('startWriting',{projectId:s.projectId,objectId:target.objectId,runId:created.runId},e)).replayed,true);
 const backup=join(c.root,'backup'),destination=join(c.root,'restored');createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination});
 const restored=new Core(destination),restoredRun=restored.query({type:'executionRun',projectId:s.projectId,runId:run.runId});assert.deepEqual(restoredRun.workItems[0].attempts[0].runtime.delivery.provenance.configuration,configuration);
 assert.equal(restored.query({projectId:s.projectId,type:'agentCandidate',candidateId:received.candidateId}).revisionId,received.revisionId);
});
