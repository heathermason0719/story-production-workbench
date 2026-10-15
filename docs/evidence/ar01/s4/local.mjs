import {spawn} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {platform,arch,release} from 'node:os';
import {hash} from '../../../../src/contracts.mjs';
const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('Fresh result directory required');mkdirSync(out);
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['package.json','docs/evidence/ar01/s1/mutations.mjs','docs/evidence/ar01/s2/browser.mjs','docs/evidence/ar01/s2/lifecycle.mjs','docs/evidence/ar01/s4/local.mjs']);
const sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))]));
const results={},smoke='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
async function run(name,exe,args){console.error(name);const started=Date.now(),child=spawn(exe,args,{stdio:['ignore','pipe','pipe']});let stdout='',stderr='';child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);const exitCode=await new Promise((r,j)=>{child.once('error',j);child.once('close',r);});for(const [ext,data]of [['stdout',stdout],['stderr',stderr]])writeFileSync(join(out,name+'.'+ext+'.txt'),data,{flag:'wx'});results[name]={command:[exe,...args],elapsedMs:Date.now()-started,exitCode,stdout:name+'.stdout.txt',stderr:name+'.stderr.txt'};if(exitCode!==0)throw Error(name+' failed');}
let error;try{
 await run('smoke',process.execPath,['--test','--test-reporter=tap','--test-name-pattern='+smoke,'tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
 await run('syntax','npm',['run','check']);
 await run('mutations',process.execPath,['docs/evidence/ar01/s1/mutations.mjs',join(out,'mutations')]);
 for(const mode of ['initial-expiry','pending-expiry','story-reentry','interrupted-deeplink'])await run(mode,process.execPath,['docs/evidence/ux01/browser.mjs','--'+mode,join(out,mode)]);
 await run('ux02b',process.execPath,['docs/evidence/ux02b/browser.mjs',join(out,'ux02b')]);
 await run('new-frontend',process.execPath,['docs/evidence/ar01/s2/browser.mjs',join(out,'new-frontend')]);
 await run('lifecycle',process.execPath,['docs/evidence/ar01/s2/lifecycle.mjs',join(out,'lifecycle')]);
}catch(e){error={message:e.message,stack:e.stack};}
const targetUnchanged=files.every(f=>hash(readFileSync(f))===sourceSha256[f]),ok=!error&&targetUnchanged;
const report={schema:'ar01-local-acceptance/v1',ok,environment:{node:process.version,executable:process.execPath,platform:platform(),arch:arch(),release:release()},sourceSha256,targetUnchanged,results,error,newModelCalls:0};writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok,results,error}));if(!ok)process.exitCode=1;
