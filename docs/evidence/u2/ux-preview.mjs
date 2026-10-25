import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync,readdirSync,existsSync,symlinkSync,unlinkSync} from 'node:fs';
import {resolve,join,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {syntheticRuntime,richExecutors,seedFixture} from './ux-fixtures.mjs';
const out=resolve(process.argv[2]??'');
const parent=resolve('tmp/u2/ux-rebuild/preview');
if(!process.argv[2]||!out.startsWith(parent+'/'))throw Error('fresh run directory under tmp/u2/ux-rebuild/preview required');
if(existsSync(out))throw Error('preview directory already exists');
mkdirSync(out,{recursive:true,mode:0o700});
const baseline=process.argv.includes('--baseline'),sourceRoot=baseline?resolve('tmp/u2/ux-rebuild/before-source'):resolve('.');
const files=[];function scan(dir){for(const d of readdirSync(dir,{withFileTypes:true})){const p=join(dir,d.name);if(d.isDirectory())scan(p);else files.push(p);}}
scan(join(sourceRoot,'src'));scan(join(sourceRoot,'web'));files.push(join(sourceRoot,'package.json'));
const sourceSha256=Object.fromEntries(files.map(f=>[relative(sourceRoot,f),createHash('sha256').update(readFileSync(f)).digest('hex')]));
const {startWriterHost}=await import(pathToFileURL(join(sourceRoot,'src/writer-host.mjs')));
const runtime=syntheticRuntime(),executors=await richExecutors(sourceRoot);
const shortLink='/private/tmp/ux-'+process.pid;
symlinkSync(out,shortLink,'dir');
let host;
try{
 host=await startWriterHost({directory:join(shortLink,'w'),writingRuntime:runtime,...executors});
 let cookie='',origin;
 async function connect(){const u=new URL(host.host.reenterConnected(host.owner.actorId).url);origin=u.origin;const r=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:u.hash.slice(1)})});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];}
 await connect();
 const call=async(method,input)=>{const r=await fetch(origin+'/api/v1',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({version:'workbench/writing/v1',method,input})});const d=await r.json();if(!d.ok)throw Error(method+': '+d.error.code);if(method==='createProject')await connect();return d.result;};
 const {writingCapabilities}=await import(pathToFileURL(join(sourceRoot,'src/workspace-application.mjs')));
 const fixture=await seedFixture({call,runtime,versionNames:Object.hasOwn(writingCapabilities,'renameRevision')});
 const url=new URL(host.host.reenterConnected(host.owner.actorId).url);url.pathname='/studio';url.search=new URLSearchParams({project:fixture.short.projectId,object:fixture.short.targetId,panel:'script'});
 const entry={schema:'u2-ux-preview/v1',baseline,pid:process.pid,url:url.href,safeUrl:url.origin+'/studio',sourceRoot,sourceSha256,fixture,newModelCalls:0,accountReads:0,records:executors.records};
 writeFileSync(join(out,'entry.json'),JSON.stringify(entry,null,2),{flag:'wx',mode:0o600});
 writeFileSync(join(out,'source-sha256.json'),JSON.stringify(sourceSha256,null,2),{flag:'wx',mode:0o600});
 console.log(JSON.stringify({ready:true,baseline,pid:process.pid,url:entry.safeUrl,entryFile:join(out,'entry.json'),fixture:{scriptChars:fixture.scriptChars,candidateChars:fixture.candidateChars,discussionPreservesDocument:fixture.discussionPreservesDocument}}));
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>host.close());await host.closed;unlinkSync(shortLink);
}catch(error){await host?.close();if(existsSync(shortLink))unlinkSync(shortLink);throw error;}
