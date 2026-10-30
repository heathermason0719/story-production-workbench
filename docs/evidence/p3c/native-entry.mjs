// Explicit original-entry delivery. This never creates a second listener or
// changes user authorizations. Private output must remain under tmp/u2/p3c.
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {spawn,execFileSync} from 'node:child_process';
import {hash,canonical} from '../../../src/contracts.mjs';
import {queryControl} from '../../../src/control.mjs';
import {trashedDocumentIds} from '../../../src/document-trash.mjs';
import {createBackup,restoreBackup,verifyBackup} from '../../../src/backup.mjs';
import {privateDirectory} from '../../../src/project-provisioning.mjs';
import {launchWriter} from '../../../src/writer-launcher.mjs';
import {contentBytes} from '../../../tests/p0d-support.mjs';
import {browser} from '../../../tests/browser-driver.mjs';

const out=resolve(process.argv[2]??''),allowed=resolve('tmp/u2/p3c');
// This option is only for a current explicit user instruction to omit backup.
// It does not relax task, recovery-write, source or original-data checks.
const backupRequired=!process.argv.includes('--no-backup');
if(!process.argv.includes('--native')||!relative(allowed,out)||relative(allowed,out).startsWith('..'))throw Error('A fresh private tmp/u2/p3c directory and --native are required');
mkdirSync(out,{mode:0o700});
const directory=resolve('workspace-data'),root=join(directory,'library'),privateRoot=join(directory,'private');
const ids=()=>readdirSync(root).filter(n=>/^[0-9a-f-]{36}$/.test(n)).sort();
const json=p=>JSON.parse(readFileSync(p,'utf8'));
function snapshot(projectDirectory){
  // A single read transaction avoids mixing tables or transient startup locks.
  const db=new DatabaseSync(join(projectDirectory,'metadata.sqlite'),{readOnly:true});let rows;
  try{db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=5000; BEGIN');rows=Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(({name})=>[name,db.prepare(`SELECT * FROM "${name}"`).all().map(row=>{const r={...row};if(['working_drafts','edit_conflicts'].includes(name)&&r.source_inputs===null)delete r.source_inputs;if(name==='execution_attempts')delete r.lease_key_hash;return r;}).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b),'en'))]));}finally{db.close();}
  delete rows.review_sessions;delete rows.approval_grants;
  return {tables:Object.fromEntries(Object.entries(rows).map(([table,value])=>[table,hash(canonical(value))])),blobs:Object.fromEntries(Object.entries(contentBytes(projectDirectory)).map(([name,bytes])=>[name,hash(Buffer.from(bytes,'base64'))]))};
}
function quiescent(projectDirectory){
  const db=new DatabaseSync(join(projectDirectory,'metadata.sqlite'),{readOnly:true});
  try{
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=5000; BEGIN');
    const rows=table=>db.prepare(`SELECT * FROM ${table}`).all();
    assert.ok(rows('execution_attempts').every(r=>r.status!=='running'),'An existing execution is active');
    assert.ok(rows('execution_dispatches').every(r=>!['reserved','submitted','unknown','cancel_requested'].includes(r.status)),'An existing submission needs reconciliation');
    assert.ok(rows('discussion_turns').every(r=>!['submitted','running','unknown','cancel_requested'].includes(r.status)),'An existing discussion needs reconciliation');
    const projectId=db.prepare('SELECT id FROM projects WHERE singleton=1').get().id;
    const control=queryControl(db,{type:'projectControl',projectId}),bindings=rows('creation_plan_bindings').map(r=>JSON.parse(r.payload)),hidden=new Set(trashedDocumentIds(db));
    let blockedRemaining=0;
    for(const a of control.authorizations.filter(a=>a.payload.creation)){
      const p=a.payload,v=db.prepare('SELECT * FROM creation_plan_versions WHERE id=?').get(p.creation.planVersionId),current=JSON.parse(db.prepare('SELECT payload FROM creation_plan_versions WHERE plan_id=? ORDER BY version DESC LIMIT 1').get(v.plan_id).payload);
      // Exhaustion/revocation may block dispatch only after a context snapshot
      // has been written. For this explicit handoff allow only a current plan
      // that progress() rejects at assertPlanLive before any recovery write.
      assert.ok(current.targets.some(t=>hidden.has(t.objectId)),'An existing creation could write recovery facts; leave the original host untouched');
      blockedRemaining+=p.creation.targetIds.filter(id=>!bindings.some(b=>b.targetId===id&&b.authorizationId===a.id&&b.origin==='automatic')).length;
    }
    // This is the first original-entry handoff for intelligent production.
    // A new native conversion appearing meanwhile requires a fresh state review.
    assert.ok(rows('creation_requests').every(r=>!String(JSON.parse(r.intent).schema??'').startsWith('production-generation')),'A native production conversion appeared during delivery preparation');
    return {blockedRemaining};
  }finally{db.close();}
}
const protectedFiles=['owner.json','codex-binding.json','address.json'].map(f=>join(privateRoot,f)).filter(existsSync),protectedHashes=protectedFiles.map(f=>hash(readFileSync(f)));
const sourceFiles=['src','web'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['docs/evidence/p3c/native-entry.mjs','打开统一工作台.command']);
const report={schema:'p3c-native-entry/v1',applicationCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),backupMode:backupRequired?'backup_and_restore_check':'omitted_by_explicit_request',sourceSha256:Object.fromEntries(sourceFiles.map(f=>[f,hash(readFileSync(f))])),gates:{},newModelCalls:0,catalogRefreshes:0,humanExperience:'pending_user'};
let chrome;
try{
  const projects=ids();assert.ok(projects.length);const port=json(join(privateRoot,'address.json')).port;assert.ok(Number.isSafeInteger(port)&&port>0);
  report.preflight=projects.map(id=>quiescent(join(root,id)));report.projectCount=projects.length;report.originalPort=port;
  // Native stop is idempotent only when the listener is absent. A timeout is
  // an unknown outcome and is not retried or replaced with process signalling.
  await launchWriter({directory,stop:true,open:false});
  for(let i=0;i<100&&existsSync(join(privateRoot,'control.sock'));i++)await new Promise(r=>setTimeout(r,50));
  assert.equal(existsSync(join(privateRoot,'control.sock')),false,'Original host did not close');
  for(const id of projects)quiescent(join(root,id));
  const before=Object.fromEntries(projects.map(id=>[id,snapshot(join(root,id))]));
  writeFileSync(join(out,'before.json'),JSON.stringify(before,null,2),{flag:'wx',mode:0o600});
  const backups=join(directory,'backups'),backupInventory=existsSync(backups)?readdirSync(backups).sort():null;
  if(backupRequired){
    privateDirectory(backups);const backupRoot=mkdtempSync(join(backups,'p3c-before-entry-'));report.backupRoot=backupRoot;
    const restoredRoot=join(out,'backup-check');privateDirectory(restoredRoot);
    for(const projectId of projects){const backup=join(backupRoot,projectId);createBackup({root,projectId,destination:backup});verifyBackup(backup);const restored=restoreBackup({backup,destination:join(restoredRoot,projectId)});assert.deepEqual(snapshot(restored.projectDirectory),before[projectId]);assert.deepEqual(snapshot(join(root,projectId)),before[projectId]);}
    report.gates.allOriginalBackupsRestoredEqual=true;
  }
  for(const id of projects)quiescent(join(root,id));
  const started=await launchWriter({directory,open:false,studio:true}),url=new URL(started.url);assert.equal(url.pathname,'/studio');assert.equal(Number(url.port),port);url.searchParams.set('panel','overview');
  report.gates.sameOriginalPort=true;
  for(const file of ['studio.html','studio.js','studio-production.js','studio-production-generation.js','studio-production.css','studio-api.js','studio-settings.js','studio-settings.css']){const response=await fetch(url.origin+(file==='studio.html'?'/studio':'/'+file));assert.equal(response.status,200,file);assert.equal(hash(Buffer.from(await response.arrayBuffer())),hash(readFileSync('web/'+file)),file);}
  report.gates.currentProductionAssets=true;
  {const response=await fetch(url.origin+'/studio');assert.ok((await response.text()).includes('studio-settings-open'));report.gates.currentServiceSettingsEntry=true;}
  chrome=await browser();const page=await chrome.page('about:blank');
  await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('studio:v1:'+${JSON.stringify(json(join(privateRoot,'owner.json')).actorId)},JSON.stringify({last:{projectId:${JSON.stringify(projects[0])},panel:'script'}}));window.__nativeBlocked=[];const originalFetch=window.fetch.bind(window);window.fetch=(path,options)=>{let payload={};try{payload=JSON.parse(options?.body??'{}');}catch{}const method=payload.method??path;if(!['/api/connect','inspectSession','listProjects','listProductionGenerations','readServiceSettings'].includes(method)){window.__nativeBlocked.push(method);throw Error('NATIVE_PICKER_ONLY');}return originalFetch(path,options);};`});
  await page.cdp('Page.navigate',{url:url.href});await page.wait("document.body?.dataset.status==='picker'");
  assert.equal(await page.evaluate("document.querySelectorAll('#project-list .project-card').length"),projects.length);assert.deepEqual(await page.evaluate('window.__nativeBlocked'),[]);assert.deepEqual(chrome.errors,[]);
  const generationCounts=await page.evaluate(`(async()=>{const counts=[];for(const projectId of ${JSON.stringify(projects)}){const r=await(await fetch('/api/v1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:'workbench/writing/v1',method:'listProductionGenerations',input:{projectId}})})).json();if(!r.ok||!Array.isArray(r.result))throw Error('Current production API unavailable');counts.push(r.result.length);}return counts;})()`);
  assert.ok(generationCounts.every(n=>n===0));report.gates.currentProductionBackend=true;
  writeFileSync(join(out,'original-entry-picker.png'),await page.screenshot(),{flag:'wx',mode:0o600});report.gates.originalPickerVerified=true;
  assert.deepEqual(ids(),projects);for(const id of projects){assert.deepEqual(snapshot(join(root,id)),before[id]);quiescent(join(root,id));}
  assert.ok(protectedFiles.every((file,i)=>hash(readFileSync(file))===protectedHashes[i]));
  report.gates.originalFactsAndBodyBytesUnchanged=true;report.gates.originalPrivateConfigurationUnchanged=true;
  if(!backupRequired){assert.deepEqual(existsSync(backups)?readdirSync(backups).sort():null,backupInventory);assert.equal(existsSync(join(out,'backup-check')),false);report.gates.noBackupOrRestorePerformed=true;}
  if(process.argv.includes('--open')){const fresh=new URL((await launchWriter({directory,open:false,studio:true})).url);fresh.searchParams.set('panel','overview');const child=spawn('/usr/bin/open',['-a','Google Chrome',fresh.href],{stdio:'ignore'});await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('Original browser open failed')));});report.originalChromeOpenRequested=true;}
  report.ok=true;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};process.exitCode=1;}
finally{await chrome?.close();report.targetUnchanged=sourceFiles.every(file=>hash(readFileSync(file))===report.sourceSha256[file]);report.ok=!!report.ok&&report.targetUnchanged;writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});console.log(JSON.stringify({ok:report.ok,projects:report.projectCount,originalPort:report.originalPort,gates:report.gates,newModelCalls:report.newModelCalls,error:report.error?.message}));if(!report.ok)process.exitCode=1;}
