import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, statSync, chmodSync, symlinkSync, unlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServiceRegistry } from '../src/service-registry.mjs';
import { createServiceCredentialStore } from '../src/service-credentials.mjs';

const root=resolve('tmp/u2/service-settings/registry-tests');mkdirSync(root,{recursive:true});
const fresh=()=>{const base=mkdtempSync(join(root,'run-')),directory=join(base,'registry'),secrets=join(base,'credentials');const credentialStore=createServiceCredentialStore({directory:secrets});return {directory,secrets,credentialStore,registry:createServiceRegistry({directory,credentialStore})};};
const profile={name:'我的合成服务',provider:'openai',enabled:true};
const create=(registry,overrides={})=>registry.save({actorId:'alice',commandId:'create-a',expectedVersion:0,service:profile,secret:{action:'replace',value:'synthetic-only-a'},...overrides});

test('actor isolation, immutable revisions and lazy credentials keep existing tasks bound through editing and removal',()=>{
  const {registry,directory,secrets,credentialStore}=fresh();
  assert.deepEqual(registry.read({actorId:'alice'}),{version:0,services:[],defaults:{image:null,video:null,audio:null,text:null}});
  const initial=create(registry),id=initial.serviceId;
  assert.equal(initial.version,1);assert.equal(initial.revision,1);
  assert.equal(initial.state.services[0].hasSecret,true);
  assert.deepEqual(registry.read({actorId:'bob'}).services,[]);
  assert.throws(()=>registry.resolve({actorId:'bob',serviceId:id,revision:1}),{code:'SERVICE_NOT_FOUND'});
  const pinned=registry.resolve({actorId:'alice',serviceId:id,revision:1});
  assert.equal(JSON.stringify(initial).includes('synthetic-only'),false);
  assert.equal(JSON.stringify(pinned).includes('synthetic-only'),false);
  assert.equal(pinned.getApiKey(),'synthetic-only-a');
  registry.save({actorId:'alice',commandId:'replace',expectedVersion:1,service:{...profile,id,name:'新名字'},secret:{action:'replace',value:'synthetic-only-b'}});
  assert.equal(registry.resolve({actorId:'alice',serviceId:id}).getApiKey(),'synthetic-only-b');
  registry.save({actorId:'alice',commandId:'disable',expectedVersion:2,service:{...profile,id,enabled:false}});
  assert.throws(()=>registry.resolve({actorId:'alice',serviceId:id}),{code:'SERVICE_DISABLED'});
  assert.equal(pinned.getApiKey(),'synthetic-only-a');
  registry.remove({actorId:'alice',commandId:'remove',expectedVersion:3,serviceId:id});
  assert.deepEqual(registry.read({actorId:'alice'}).services,[]);
  assert.throws(()=>registry.resolve({actorId:'alice',serviceId:id}),{code:'SERVICE_NOT_FOUND'});
  const reopened=createServiceRegistry({directory,credentialStore:createServiceCredentialStore({directory:secrets})});
  assert.equal(reopened.resolve({actorId:'alice',serviceId:id,revision:2}).getApiKey(),'synthetic-only-b');
  assert.deepEqual(reopened.save({actorId:'alice',commandId:'create-a',expectedVersion:0,service:profile,secret:{action:'replace',value:'synthetic-only-a'}}),initial);
  for(const dir of [directory,secrets])for(const name of readdirSync(dir))assert.equal(readFileSync(join(dir,name)).includes(Buffer.from('synthetic-only')),false);
  assert.equal(credentialStore.get({actorId:'alice',credentialRef:pinned.credentialRef}),'synthetic-only-a');
});

test('CAS and semantic command fingerprints reject stale or altered retries across registry instances',()=>{
  const {directory,credentialStore,registry}=fresh();
  const stale=createServiceRegistry({directory,credentialStore});
  const result=create(registry);
  assert.deepEqual(create(stale),result);
  assert.throws(()=>create(stale,{secret:{action:'replace',value:'synthetic-only-other'}}),{code:'IDEMPOTENCY_CONFLICT'});
  assert.throws(()=>create(stale,{commandId:'different'}),{code:'SERVICE_VERSION_CONFLICT'});
  assert.equal(stale.read({actorId:'alice'}).version,1);
  assert.equal(create(stale,{actorId:'bob'}).version,1);
  assert.throws(()=>stale.save({actorId:'alice',commandId:'bad',expectedVersion:1,service:{...profile,id:result.serviceId,provider:'bailian'}}),{code:'SERVICE_PROVIDER_SECRET_CHANGE_REQUIRED'});
  assert.equal(stale.read({actorId:'alice'}).version,1);
});

test('explicit keep and remove secrets preserve old revisions but refuse new execution without credentials',()=>{
  const {registry}=fresh(),first=create(registry),id=first.serviceId;
  registry.save({actorId:'alice',commandId:'keep',expectedVersion:1,service:{...profile,id},secret:{action:'keep'}});
  assert.equal(registry.resolve({actorId:'alice',serviceId:id}).getApiKey(),'synthetic-only-a');
  registry.save({actorId:'alice',commandId:'clear',expectedVersion:2,service:{...profile,id},secret:{action:'remove'}});
  assert.equal(registry.read({actorId:'alice'}).services[0].hasSecret,false);
  assert.throws(()=>registry.resolve({actorId:'alice',serviceId:id}),{code:'SERVICE_SECRET_REQUIRED'});
  assert.equal(registry.resolve({actorId:'alice',serviceId:id,revision:1}).getApiKey(),'synthetic-only-a');
});

test('capability defaults pin exact active service revisions and Codex metadata, remove clears future selection',()=>{
  const {registry}=fresh(),first=create(registry),id=first.serviceId;
  const selection={serviceId:id,revision:1,model:'synthetic-image',options:{size:'1024x1024'}};
  registry.setDefault({actorId:'alice',commandId:'image',expectedVersion:1,capability:'image',selection});
  const text={accountId:'main',model:'synthetic-text',reasoningEffort:'high'};
  registry.setDefault({actorId:'alice',commandId:'text',expectedVersion:2,capability:'text',selection:text});
  assert.deepEqual(registry.read({actorId:'alice'}).defaults,{image:selection,video:null,audio:null,text});
  assert.throws(()=>registry.setDefault({actorId:'bob',commandId:'image',expectedVersion:0,capability:'image',selection}),{code:'SERVICE_NOT_FOUND'});
  registry.remove({actorId:'alice',commandId:'remove',expectedVersion:3,serviceId:id});
  assert.deepEqual(registry.read({actorId:'alice'}).defaults,{image:null,video:null,audio:null,text});
});

test('registry rejects tampered, missing initialized data, insecure path and abandoned writer lock',()=>{
  for(const damage of ['tamper','missing','permissions','symlink','lock']){
    const {registry,directory}=fresh();create(registry);
    const file=join(directory,'registry.json');
    if(damage==='tamper'){const doc=JSON.parse(readFileSync(file,'utf8'));doc.payload.actors.alice.version=0;writeFileSync(file,JSON.stringify(doc),{mode:0o600});}
    else if(damage==='missing')unlinkSync(file);
    else if(damage==='permissions')chmodSync(file,0o644);
    else if(damage==='symlink'){const original=readFileSync(file);unlinkSync(file);const target=join(directory,'target');writeFileSync(target,original,{mode:0o600});symlinkSync(target,file);}
    else writeFileSync(join(directory,'registry.lock'),'interrupted writer',{mode:0o600});
    if(damage==='lock')assert.throws(()=>create(registry,{commandId:'next',expectedVersion:1}),{code:'SERVICE_STORAGE_BUSY'});
    else assert.throws(()=>registry.read({actorId:'alice'}),e=>['CORRUPT_SERVICE_STORAGE','INSECURE_SERVICE_STORAGE'].includes(e.code));
  }
});

test('strict bounded metadata and secret contracts reject endpoint or hidden credential injection without changes',()=>{
  const {registry,directory}=fresh();
  for(const service of [{...profile,provider:'other'},{...profile,endpoint:'https://example.invalid'},{...profile,defaults:{image:{apiKey:'synthetic-only'}}},{...profile,defaults:{image:{nested:{Authorization:'synthetic-only'}}}},{...profile,region:'mars'}])assert.throws(()=>create(registry,{service}),{code:'INVALID_SERVICE_CONFIG'});
  for(const secret of ['synthetic-only',{action:'replace',value:''},{action:'keep',value:'hidden'},{action:'remove',extra:true},null])assert.throws(()=>create(registry,{secret}),e=>['INVALID_SERVICE_SECRET','INVALID_SERVICE_CONFIG'].includes(e.code));
  assert.equal(registry.read({actorId:'alice'}).version,0);
  assert.equal(statSync(directory).mode&0o777,0o700);
});

test('lost save replies are recovered by actor-bound command ID alone without retaining or reentering secrets',()=>{
  const {registry,directory,credentialStore}=fresh();
  assert.deepEqual(registry.outcome({actorId:'alice',commandId:'create-a'}),{status:'absent'});
  const result=create(registry);
  const reopened=createServiceRegistry({directory,credentialStore});
  assert.deepEqual(reopened.outcome({actorId:'alice',commandId:'create-a'}),{status:'applied',result});
  assert.deepEqual(reopened.outcome({actorId:'bob',commandId:'create-a'}),{status:'absent'});
  const dto=JSON.stringify(reopened.outcome({actorId:'alice',commandId:'create-a'}));
  for(const forbidden of ['synthetic-only','credentialRef','fingerprint','getApiKey'])assert.equal(dto.includes(forbidden),false);
});

test('defaults advance only future selection and disabling clears defaults while existing pinned work remains exact',()=>{
  const {registry}=fresh(),first=create(registry),serviceId=first.serviceId;
  registry.setDefault({actorId:'alice',commandId:'default',expectedVersion:1,capability:'image',selection:{serviceId,revision:1,model:'synthetic-image'}});
  const task=registry.resolve({actorId:'alice',serviceId,revision:1});
  registry.save({actorId:'alice',commandId:'edit',expectedVersion:2,service:{...profile,id:serviceId,name:'后来改名'},secret:{action:'replace',value:'synthetic-only-new'}});
  assert.equal(registry.read({actorId:'alice'}).defaults.image.revision,2);
  assert.equal(task.service.name,'我的合成服务');
  assert.equal(task.getApiKey(),'synthetic-only-a');
  assert.throws(()=>registry.setDefault({actorId:'alice',commandId:'old-default',expectedVersion:3,capability:'image',selection:{serviceId,revision:1,model:'synthetic-image'}}),{code:'SERVICE_REVISION_CONFLICT'});
  registry.save({actorId:'alice',commandId:'disable',expectedVersion:3,service:{...profile,id:serviceId,enabled:false}});
  assert.equal(registry.read({actorId:'alice'}).defaults.image,null);
  assert.equal(registry.resolve({actorId:'alice',serviceId,revision:1}).getApiKey(),'synthetic-only-a');
});

test('uncommitted encrypted artifacts cannot publish a configuration and retry retains original CAS and journal',()=>{
  const {registry,directory,credentialStore,secrets}=fresh(),first=create(registry);
  // Simulate a crash/error after encrypted credential fsync but before metadata commit.
  let interrupt=true;
  const interruptedStore={...credentialStore,put(command){const result=credentialStore.put(command);if(interrupt)throw Object.assign(new Error('SYNTHETIC_STORAGE_INTERRUPTION'),{code:'SYNTHETIC_STORAGE_INTERRUPTION'});return result;}};
  const writer=createServiceRegistry({directory,credentialStore:interruptedStore});
  const command={actorId:'alice',commandId:'after-crash',expectedVersion:1,service:{...profile,id:first.serviceId},secret:{action:'replace',value:'synthetic-only-replacement'}};
  assert.throws(()=>writer.save(command),{code:'SYNTHETIC_STORAGE_INTERRUPTION'});
  assert.equal(registry.read({actorId:'alice'}).version,1);
  assert.deepEqual(registry.outcome({actorId:'alice',commandId:'after-crash'}),{status:'absent'});
  assert.equal(registry.resolve({actorId:'alice',serviceId:first.serviceId}).getApiKey(),'synthetic-only-a');
  interrupt=false;const saved=writer.save(command);
  assert.equal(saved.version,2);
  assert.equal(createServiceRegistry({directory,credentialStore}).resolve({actorId:'alice',serviceId:first.serviceId}).getApiKey(),'synthetic-only-replacement');
  for(const file of readdirSync(secrets))assert.equal(readFileSync(join(secrets,file)).includes(Buffer.from('synthetic-only-replacement')),false);
});

test('read and public outcomes never decrypt secrets; exact trusted getter is lazy',()=>{
  const {directory,credentialStore,registry}=fresh(),first=create(registry);
  let reads=0;
  const checking=createServiceRegistry({directory,credentialStore:{...credentialStore,get(command){reads++;return credentialStore.get(command);}}});
  checking.read({actorId:'alice'});checking.outcome({actorId:'alice',commandId:'create-a'});
  const selected=checking.resolve({actorId:'alice',serviceId:first.serviceId,revision:1});
  assert.equal(reads,0);assert.equal(selected.getApiKey(),'synthetic-only-a');assert.equal(reads,1);
});


test('independent host processes cannot both commit the same actor baseline',async()=>{
  const {directory,secrets,registry}=fresh();
  const script=`import {createServiceRegistry} from './src/service-registry.mjs';import {createServiceCredentialStore} from './src/service-credentials.mjs';const r=createServiceRegistry({directory:process.argv[1],credentialStore:createServiceCredentialStore({directory:process.argv[2]})});try{r.save({actorId:'alice',commandId:process.argv[3],expectedVersion:0,service:{name:'Parallel synthetic',provider:'openai',enabled:false}});process.stdout.write('applied');}catch(error){process.stdout.write(error.code);}`;
  const run=commandId=>new Promise((accept,reject)=>{
    const child=spawn(process.execPath,['--input-type=module','-e',script,directory,secrets,commandId],{cwd:resolve('.'),stdio:['ignore','pipe','pipe']});
    let output='',errors='';child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>errors+=chunk);child.on('error',reject);child.on('exit',code=>code===0?accept(output):reject(new Error('Synthetic child failed: '+errors)));
  });
  const results=await Promise.all([run('parallel-a'),run('parallel-b')]);
  assert.equal(results.filter(value=>value==='applied').length,1);
  assert.equal(results.filter(value=>['SERVICE_VERSION_CONFLICT','SERVICE_STORAGE_BUSY'].includes(value)).length,1);
  assert.equal(registry.read({actorId:'alice'}).version,1);
  assert.equal(registry.read({actorId:'alice'}).services.length,1);
});
