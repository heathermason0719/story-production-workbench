// Explicit handoff preparation: preserve the existing native library, restart
// its host on current code, then inspect the new picker without opening a work
// or asking either account for its catalog. No model path is exercised here.
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {homedir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {hash,canonical} from '../../../src/contracts.mjs';
import {createBackup,restoreBackup,verifyBackup} from '../../../src/backup.mjs';
import {privateDirectory} from '../../../src/project-provisioning.mjs';
import {launchWriter,nativeRequest} from '../../../src/writer-launcher.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
import {validateRevisionNameFacts,validateRevisionNameDatabase} from '../../../src/revision-names.mjs';
import {browser} from '../../../tests/browser-driver.mjs';

const out=resolve(process.argv[2]??''),allowed=resolve('tmp/u2');
if(!process.argv.includes('--native')||!relative(allowed,out)||relative(allowed,out).startsWith('..'))throw Error('--native and a fresh private tmp/u2 output directory are required');
mkdirSync(out,{mode:0o700});
const directory=resolve('workspace-data'),root=join(directory,'library'),privateRoot=join(directory,'private');
privateDirectory(directory);privateDirectory(root);privateDirectory(privateRoot);
const ids=()=>readdirSync(root).filter(n=>/^[0-9a-f-]{36}$/.test(n)).sort();
function snapshot(projectDirectory){
  const rows=facts(projectDirectory);delete rows.review_sessions;delete rows.approval_grants;
  const db=new DatabaseSync(join(projectDirectory,'metadata.sqlite'),{readOnly:true});
  let version;try{version=db.prepare('PRAGMA user_version').get().user_version;}finally{db.close();}
  return {version,tables:Object.fromEntries(Object.entries(rows).map(([table,value])=>[table,hash(canonical(value))])),blobs:Object.fromEntries(Object.entries(contentBytes(projectDirectory)).map(([name,bytes])=>[name,hash(Buffer.from(bytes,'base64'))]))};
}
function assertQuiescent(projectDirectory){
  const rows=facts(projectDirectory);
  assert.ok((rows.execution_attempts??[]).every(r=>r.status!=='running'),'An existing writing attempt is active');
  assert.ok((rows.execution_dispatches??[]).every(r=>!['reserved','submitted','unknown','cancel_requested'].includes(r.status)),'An existing dispatch needs reconciliation');
  assert.ok((rows.discussion_turns??[]).every(r=>!['submitted','running','unknown','cancel_requested'].includes(r.status)),'An existing discussion needs reconciliation');
}
const clients=join(privateRoot,'clients');
const clientEntries=()=>existsSync(clients)?readdirSync(clients,{recursive:true}).sort():[];
const protectedFiles=['owner.json','codex-binding.json','address.json'].map(f=>join(privateRoot,f)).concat(['.codex','.codex-alt'].flatMap(d=>['auth.json','config.toml','installation_id','models_cache.json','.env'].map(f=>join(homedir(),d,f)))).filter(existsSync);
const protectedHashes=protectedFiles.map(f=>hash(readFileSync(f))),clientsBefore=clientEntries();
const sourceFiles=['src','web'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['docs/evidence/u2/native-entry.mjs','打开统一工作台.command']);
const report={schema:'u2-native-handoff/v2',newModelCalls:0,catalogRefreshes:0,defaultEntry:'/write',entry:'/studio',humanAcceptance:'pending_user',sourceSha256:Object.fromEntries(sourceFiles.map(f=>[f,hash(readFileSync(f))])),gates:{},works:[]};
let chrome,page;
try{
  const projects=ids();assert.ok(projects.length);for(const id of projects)assertQuiescent(join(root,id));
  const pidFile=join(privateRoot,'host.pid'),previousPid=existsSync(pidFile)?readFileSync(pidFile,'utf8').trim():null;
  // One trusted stop request, with no PID signalling or uncertain retry.
  await launchWriter({directory,stop:true,open:false});
  for(let i=0;i<100&&existsSync(join(privateRoot,'control.sock'));i++)await new Promise(r=>setTimeout(r,50));
  assert.equal(existsSync(join(privateRoot,'control.sock')),false,'Previous host did not close');
  for(const id of projects)assertQuiescent(join(root,id));
  const before=Object.fromEntries(projects.map(id=>[id,snapshot(join(root,id))]));
  writeFileSync(join(out,'before.json'),JSON.stringify(before,null,2),{flag:'wx',mode:0o600});
  const backups=join(directory,'backups');privateDirectory(backups);const backupRoot=mkdtempSync(join(backups,'u2-before-studio-'));report.backupRoot=backupRoot;
  const restoredRoot=join(out,'backup-check');privateDirectory(restoredRoot);
  for(const projectId of projects){
    const backup=join(backupRoot,projectId),manifest=createBackup({root,projectId,destination:backup});verifyBackup(backup);
    const restored=restoreBackup({backup,destination:join(restoredRoot,projectId)});
    assert.deepEqual(snapshot(restored.projectDirectory),before[projectId]);
    assert.deepEqual(snapshot(join(root,projectId)),before[projectId]);
    report.works.push({projectId,backupSchema:manifest.schemaVersion,backupVerified:true,restoredFactsAndBlobsEqual:true});
  }
  report.gates.preUpgradeBackupAndRestoration=true;
  const started=await launchWriter({directory,open:false,studio:true}),url=new URL(started.url);assert.equal(url.pathname,'/studio');
  const currentPid=readFileSync(pidFile,'utf8').trim();if(previousPid!==null)assert.notEqual(currentPid,previousPid);report.gates.newHostLoaded=true;
  for(const file of ['studio.html','studio.js','studio.css','studio-assistant.js','studio-editor.js','studio-presentation.js','writing-client.js','writing.js']){
    const response=await fetch(url.origin+(file==='studio.html'?'/studio':'/'+file));assert.equal(response.status,200,file);assert.equal(hash(Buffer.from(await response.arrayBuffer())),hash(readFileSync('web/'+file)),file);
  }
  report.gates.currentNativeAssets=true;
  chrome=await browser();page=await chrome.page('about:blank');
  // The native check stops at the picker. A deny list is insufficient: permit
  // only the fixed read/connect operations required by this screen.
  const readOnlyPicker=`window.__nativeBlocked=[];const originalFetch=window.fetch.bind(window);window.fetch=(path,options)=>{let payload={};try{payload=JSON.parse(options?.body??'{}');}catch{}const method=payload.method??path;if(!['/api/connect','inspectSession','listProjects'].includes(method)){window.__nativeBlocked.push(method);throw Error('NATIVE_HANDOFF_READONLY_BOUNDARY');}return originalFetch(path,options);};`;
  await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:readOnlyPicker});
  await page.cdp('Page.navigate',{url:url.href});await page.wait("document.body?.dataset.status==='picker'");
  assert.equal(await page.evaluate("document.querySelectorAll('#project-list .project-card').length"),projects.length);
  assert.deepEqual(await page.evaluate('window.__nativeBlocked'),[]);assert.deepEqual(chrome.errors,[]);
  writeFileSync(join(out,'native-studio-picker.png'),await page.screenshot(),{flag:'wx',mode:0o600});
  report.gates.nativePickerShowsExistingLibrary=true;
  const legacy=new URL((await nativeRequest(join(privateRoot,'control.sock'),'open')).url);assert.equal(legacy.pathname,'/write');assert.equal(legacy.origin,url.origin);
  const oldPage=await chrome.page('about:blank');await oldPage.cdp('Page.addScriptToEvaluateOnNewDocument',{source:readOnlyPicker});await oldPage.cdp('Page.navigate',{url:legacy.href});await oldPage.wait("document.body?.dataset.ready==='true' && !!document.querySelector('#project-select')");
  assert.equal(await oldPage.evaluate("document.querySelectorAll('#project-select option').length"),projects.length+1);
  assert.deepEqual(await oldPage.evaluate('window.__nativeBlocked'),[]);assert.deepEqual(chrome.errors,[]);
  writeFileSync(join(out,'native-write-picker.png'),await oldPage.screenshot(),{flag:'wx',mode:0o600});report.gates.legacyDefaultAndPickerPreserved=true;
  assert.deepEqual(ids(),projects);
  for(const projectId of projects){
    const directory=join(root,projectId),after=snapshot(directory),prior=before[projectId];assert.equal(after.version,20);
    for(const [table,digest]of Object.entries(prior.tables))assert.equal(after.tables[table],digest,table);
    for(const table of Object.keys(after.tables).filter(t=>!(t in prior.tables))){assert.ok(['discussion_threads','discussion_turns','revision_names'].includes(table));if(table!=='revision_names')assert.equal(after.tables[table],hash(canonical([])));}
    const rows=facts(directory);validateRevisionNameFacts(rows,projectId);
    const db=new DatabaseSync(join(directory,'metadata.sqlite'),{readOnly:true});try{validateRevisionNameDatabase(db);}finally{db.close();}
    if(!Object.hasOwn(prior.tables,'revision_names'))assert.ok(rows.revision_names.every(r=>r.name_version===0&&r.version_name==='版本 '+r.version_number));
    assert.deepEqual(after.blobs,prior.blobs);
  }
  assert.deepEqual(clientEntries(),clientsBefore);assert.ok(protectedFiles.every((file,i)=>hash(readFileSync(file))===protectedHashes[i]));
  report.gates.existingBusinessFactsAndBlobsPreserved=true;report.gates.revisionNamesCompleteAndValid=true;report.gates.noCatalogOrModelActivity=true;report.gates.accountAndHostConfigurationPreserved=true;
  report.projectCount=projects.length;report.ok=true;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};if(page)writeFileSync(join(out,'failure.png'),await page.screenshot().catch(()=>Buffer.alloc(0)),{flag:'wx',mode:0o600});process.exitCode=1;}
finally{
  await chrome?.close();report.targetUnchanged=sourceFiles.every(file=>hash(readFileSync(file))===report.sourceSha256[file]);report.ok=!!report.ok&&report.targetUnchanged;
  writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});console.log(JSON.stringify({ok:report.ok,projects:report.projectCount,gates:report.gates,newModelCalls:0,catalogRefreshes:0,error:report.error?.message}));if(!report.ok)process.exitCode=1;
}
