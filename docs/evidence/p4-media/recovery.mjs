import assert from 'node:assert/strict';
import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {resolve,join,dirname,relative} from 'node:path';
import {spawn} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {Core} from '../../../src/core.mjs';
import {createBackup} from '../../../src/backup.mjs';
import {createWorkspaceApplication} from '../../../src/workspace-application.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
import {mediaRelations,mediaCorruptions,sha256,stable} from './oracle.mjs';

const [file,arg]=process.argv.slice(2);assert.ok(file&&arg,'successful P4 browser results.json and fresh output directory required');
const base=realpathSync(resolve('tmp/u2/p4-media')),sourceFile=realpathSync(resolve(file)),sourceRun=dirname(sourceFile),source=JSON.parse(readFileSync(sourceFile)),out=resolve(arg);
assert.ok(sourceRun.startsWith(base+'/'),'synthetic browser run only');assert.ok(out.startsWith(base+'/')&&!existsSync(out),'new isolated output only');
assert.ok(!out.startsWith(sourceRun+'/'),'restore output must be outside the denied source run');
assert.equal(source.schema,'p4-media-browser/v1');assert.equal(source.ok,true);assert.equal(source.stableTarget,true);assert.equal(source.realModelCalls,0);assert.equal(source.realProviderCalls,0);assert.equal(source.realAccountReads,0);
assert.deepEqual(source.works.map(w=>w.format).sort(),['serial','short']);
const required=[];function scan(directory){for(const entry of readdirSync(directory,{withFileTypes:true})){const file=join(directory,entry.name);if(entry.isDirectory())scan(file);else if(!file.startsWith('docs/evidence/p4-media/')||file.endsWith('.mjs'))required.push(file);}}scan('src');scan('web');scan('docs/evidence/p4-media');
for(const path of required)assert.ok(source.sourceSha256[path],'browser binds current source '+path);
for(const [path,digest]of Object.entries(source.sourceSha256)){assert.ok(!path.startsWith('/')&&!path.split('/').includes('..'),'repository relative source binding');assert.equal(sha256(readFileSync(path)),digest,'source binding '+path);}
const workspace=realpathSync(source.workspace),root=realpathSync(join(workspace,'library'));assert.ok(workspace.startsWith(sourceRun+'/'));assert.ok(root.startsWith(workspace+'/'));
mkdirSync(out,{recursive:true,mode:0o700});
const evidenceFiles=['docs/evidence/p4-media/oracle.mjs','docs/evidence/p4-media/recovery.mjs','docs/evidence/p4-media/restore.mjs','tests/p0d-support.mjs','tests/media-evidence-oracle.test.mjs'];
const report={schema:'p4-media-recovery/v1',sourceSha256:source.sourceSha256,recoverySha256:Object.fromEntries(evidenceFiles.map(path=>[path,sha256(readFileSync(path))])),realModelCalls:0,realProviderCalls:0,realAccountReads:0,scenarios:[]};
const quote=value=>'"'+value.replaceAll('"','""')+'"';

// Corruption happens only in a newly copied, synthetic backup. Rebuild its
// public envelopes so rejection tests exercise semantic facts/byte identities.
function corruptBackup(original,destination,recipe){
 cpSync(original,destination,{recursive:true,errorOnExist:true,force:false});
 const database=join(destination,'metadata.sqlite'),db=new DatabaseSync(database),old=Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(({name})=>[name,db.prepare('SELECT * FROM '+quote(name)).all().map(r=>({...r}))]));
 const changed=structuredClone(old),before=contentBytes(destination),blobs=structuredClone(before);recipe.mutate(changed,blobs);
 try{
  db.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE;');
  for(const [table,rows]of Object.entries(changed)){if(stable(rows)===stable(old[table]))continue;const triggers=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name=?").all(table);for(const t of triggers)db.exec('DROP TRIGGER '+quote(t.name));db.exec('DELETE FROM '+quote(table));if(rows.length){const columns=Object.keys(rows[0]),statement=db.prepare('INSERT INTO '+quote(table)+' ('+columns.map(quote).join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')');for(const row of rows)statement.run(...columns.map(column=>row[column]));}for(const t of triggers)db.exec(t.sql);}
  db.exec('COMMIT');
 }finally{db.close();}
 for(const [name,body]of Object.entries(blobs))if(body!==before[name])writeFileSync(join(destination,'blobs',name),Buffer.from(body,'base64'));
 const read=new DatabaseSync(database,{readOnly:true});let tables;try{tables=Object.fromEntries(read.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(({name})=>{const rows=read.prepare('SELECT * FROM '+quote(name)).all().map(r=>({...r})).sort((a,b)=>stable(a).localeCompare(stable(b),'en'));return [name,{count:rows.length,sha256:sha256(stable(rows))}];}));}finally{read.close();}
 const manifest=JSON.parse(readFileSync(join(destination,'manifest.json')));manifest.tables=tables;for(const item of [...manifest.files,...manifest.blobs]){const bytes=readFileSync(join(destination,item.path));item.size=bytes.length;item.sha256=sha256(bytes);}const encoded=stable(manifest);writeFileSync(join(destination,'manifest.json'),encoded);writeFileSync(join(destination,'COMPLETE'),sha256(encoded)+'\n');
}

async function sandbox(profile,args){
 return new Promise((resolvePromise,reject)=>{const child=spawn('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,...args],{env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe']});let stdout='',stderr='';const timer=setTimeout(()=>child.kill('SIGKILL'),60000);child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('close',(code,signal)=>{clearTimeout(timer);resolvePromise({code,signal,stdout,stderr});});});
}

try{
 for(const work of source.works){
  const member=source.member,core=new Core(root,{members:[member],confirm:()=>{throw Error('source review forbidden');}}),session=core.openReviewSession(work.projectId,member.actorId),app=createWorkspaceApplication({core});
  const entry={projectId:work.projectId,branchId:work.branchId,actorId:member.actorId,members:[member],session,actions:['edit','organize','createWriting','controlAgent','executeAgent','approveRevision','adoptRevision']},context=app.createContext({actorId:member.actorId,entries:new Map([[work.projectId,entry]])});
  let state;try{state=await app.invoke(context,{version:'workbench/writing/v1',method:'readMediaState',input:{projectId:work.projectId}});}finally{await app.close();}
  const original=realpathSync(join(root,work.projectId));assert.equal(relative(root,original),work.projectId);const tables=facts(original),blobs=contentBytes(original),relations=mediaRelations(tables,blobs);
  for(const medium of ['image','video','audio'])assert.ok(relations.receipts[medium]>0,'final browser includes '+medium+' bytes');assert.ok(relations.automaticUses>0);assert.ok(relations.humanUses>0);assert.ok(relations.receipts.localImage>0&&relations.receipts.localAudio>0,'explicit local bytes');
  assert.equal(tables.objects.filter(o=>o.kind==='Episode').length,work.format==='short'?0:2);if(work.format==='serial')assert.ok(relations.groups>0,'two-episode batch group');
  const backup=join(out,work.format+'-backup');createBackup({root,projectId:work.projectId,destination:backup});assert.deepEqual(facts(original),tables,'backup never rewrites original facts');assert.deepEqual(contentBytes(original),blobs);
  const negativeCases=[];for(const [index,recipe]of mediaCorruptions(tables,blobs).entries()){
   const copy=structuredClone(tables),bytes=structuredClone(blobs);recipe.mutate(copy,bytes);assert.throws(()=>mediaRelations(copy,bytes),undefined,recipe.name);const bad=join(out,work.format+'-bad-'+index);corruptBackup(backup,bad,recipe);negativeCases.push({name:recipe.name,backup:bad,envelopeRehashed:true});
  }
  const requiredNegative=['wrong frozen scope','wrong original receipt','wrong frozen application configuration','wrong exact speech cue','missing original media Candidate','wrong historical use predecessor','wrong stop scope','changed media bytes'];for(const name of requiredNegative)assert.ok(negativeCases.some(c=>c.name===name),'final corruption coverage '+name);
  const deniedDirectories=[sourceRun,join(workspace,'private'),resolve('workspace-data'),'/Users/xiaobaimac/.codex','/Users/xiaobaimac/.codex-alt'];
  const expected={...work,member,oldSession:session,tables,blobs,relations,state:JSON.parse(JSON.stringify(state)),deniedDirectories,negativeCases},expectedFile=join(out,work.format+'-expected.json');writeFileSync(expectedFile,JSON.stringify(expected),{flag:'wx',mode:0o600});
  for(const mode of ['offline','localhost']){
   const name=work.format+'-'+mode,profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(root)}))${deniedDirectories.map(path=>`(deny file-read* (subpath ${JSON.stringify(path)}))`).join('')}${mode==='localhost'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
   const result=await sandbox(profile,[backup,join(out,name),original,expectedFile,mode]);writeFileSync(join(out,name+'.log'),JSON.stringify(result,null,2),{flag:'wx',mode:0o600});assert.equal(result.code,0,result.stderr||result.stdout);const details=JSON.parse(result.stdout.trim().split('\n').at(-1));assert.equal(details.ok,true);report.scenarios.push(details);
  }
  assert.deepEqual(facts(original),tables,'isolated restoration leaves source facts unchanged');assert.deepEqual(contentBytes(original),blobs);
 }
 assert.equal(report.scenarios.length,4);report.targetUnchanged=[...Object.entries(report.sourceSha256),...Object.entries(report.recoverySha256)].every(([path,digest])=>sha256(readFileSync(path))===digest);assert.equal(report.targetUnchanged,true);report.ok=true;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};process.exitCode=1;}
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});console.log(JSON.stringify({ok:report.ok,scenarios:report.scenarios,error:report.error?.message.slice(0,1000),out}));
