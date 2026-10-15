import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {hash} from '../../../../src/contracts.mjs';
const base='docs/evidence/ar01/configuration',out=resolve(process.argv[2]??'');if(!process.argv[2]||existsSync(out))throw Error('fresh output file required');
const read=file=>JSON.parse(readFileSync(join(base,file))),record=(file,value)=>({file:join(base,file),sha256:hash(readFileSync(join(base,file))),...value});
const report={schema:'writing-configuration-seal/v1',gates:{},evidence:{},newModelCalls:0,humanDay:'not_started'};
try{
 const bound=d=>{for(const [file,digest]of Object.entries(d.sourceSha256??{}))assert.equal(hash(readFileSync(file)),digest,'Source changed: '+file);};
 for(const [key,file]of Object.entries({catalog:'catalog-03/results.json',browser:'browser-02/results.json',native:'native-04/results.json',main:'real-main-03/results.json',alt:'real-alt-01/results.json',local:'local-02/results.json',full:'full-02/results.json',identity:'identity-gates-01/results.json',recovery:'recovery-01/results.json'})){
  const d=read(file);assert.equal(d.ok,true,file);bound(d);report.evidence[key]=record(file,{ok:true});
 }
 const catalog=read('catalog-03/results.json');assert.equal(catalog.accounts.length,2);assert.ok(catalog.accounts.every(a=>a.available));assert.equal(catalog.accounts.find(a=>a.id==='alt').models.length,7);assert.equal(catalog.globalFilesUnchanged,true);
 const native=read('native-04/results.json'),browser=read('browser-02/results.json');for(const d of [native,browser])assert.ok(Object.values(d.gates).every(Boolean));assert.equal(native.gates.graphicalWrapper,true);assert.equal(browser.gates.configurationFailureCanExplicitlyCreateNewTask,true);
 const real=[read('real-main-03/results.json'),read('real-alt-01/results.json')];assert.deepEqual(real.map(r=>[r.accountId,r.identity.model,r.identity.reasoningEffort]),[['main','gpt-6-luna','high'],['alt','gpt-6.1-sol','medium']]);assert.notEqual(real[0].identity.accountHash,real[1].identity.accountHash);for(const r of real){assert.ok(Object.values(r.gates).every(Boolean));assert.equal(r.globalFilesUnchanged,true);assert.equal(r.identity.cliVersion,r.executor.version);assert.equal(r.executor.configuration.accountHash,r.identity.accountHash);}
 const full=read('full-02/results.json');assert.equal(full.counts.tests,719);assert.equal(full.counts.pass,719);assert.ok(['fail','cancelled','skipped','todo'].every(k=>full.counts[k]===0));
 const expectedTests=readdirSync('tests').filter(f=>f.endsWith('.test.mjs')).map(f=>'tests/'+f).sort();assert.deepEqual(full.command.slice(3),expectedTests);
 const local=read('local-02/results.json');for(const name of ['smoke','syntax','mutations','initial-expiry','pending-expiry','story-reentry','interrupted-deeplink','ux02b','new-frontend','lifecycle'])assert.equal(local.results[name].exitCode,0,name);
 const restoration=read('recovery-01/results.json');assert.equal(restoration.scenarios.length,4);assert.ok(restoration.scenarios.every(s=>s.ok&&s.initialAllFactsAndBytesEqual&&s.oldSessionRejected&&s.privateConfigurationExcluded&&s.automaticModelStarts===0));assert.ok(restoration.scenarios.filter(s=>s.mode==='workspace').every(s=>s.oldBridgeCredentialRejected));
 const review=read('review-01.json');bound(review);assert.deepEqual(review.confirmedOpenDefects,[]);assert.ok(review.findings.every(f=>f.status==='fixed and independently rechecked'));
 report.evidence.review=record('review-01.json',{confirmedOpenDefects:0});
 const behavior=readFileSync(join(base,'behavior-02/stdout.txt'),'utf8');for(const text of ['# tests 51','# pass 51','# fail 0','# skipped 0'])assert.ok(behavior.includes(text));
 const ledger=readdirSync('tmp/ar01/cfg/starts').filter(f=>f.endsWith('.json'));assert.equal(ledger.length,2);report.realStarts={used:2,authorizedMaximum:4,concurrency:1,usage:null,amount:null};
 const binding='workspace-data/private/codex-binding.json',legacy=JSON.parse(readFileSync(binding));assert.equal(legacy.version,'0.160.1');assert.equal(legacy.model,'gpt-6-astra');assert.equal(legacy.reasoningEffort,'max');report.legacyBinding={retained:true,sha256:hash(readFileSync(binding))};
 const syntax=[];for(const file of readdirSync(base).filter(f=>f.endsWith('.mjs')).map(f=>join(base,f))){const r=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);syntax.push(file);}report.evidenceScriptsSyntax=syntax;
 const diff=spawnSync('git',['diff','--check'],{encoding:'utf8'});assert.equal(diff.status,0,diff.stdout+diff.stderr);
 const historical=spawnSync('git',['diff','--quiet','HEAD','--','docs/evidence/ar01/s0','docs/evidence/ar01/s1','docs/evidence/ar01/s2','docs/evidence/ar01/s3','docs/evidence/ar01/s4']);assert.equal(historical.status,0);report.historicalAR01Unmodified=true;
 const branch=spawnSync('git',['branch','--show-current'],{encoding:'utf8'}).stdout.trim(),head=spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim();assert.equal(branch,'main');assert.ok(head.startsWith('39cffd9'));report.git={branch,head,historyUnchanged:true};
 const governance=read('governance-02.json');assert.ok(governance.errors.every(e=>(e.source_changed==='.DS_Store'&&['sha256','mtime_ns'].includes(e.field))||['duanjugenenterprisev2.3.5.4.zip','编剧工作台v1.8.8.zip'].includes(e.source_inventory_mismatch)));assert.equal(governance.errors.length,4);report.governance={file:join(base,'governance-02.json'),localLinksChecked:governance.local_markdown_links_checked,donorPreservationPass:governance.source_inventory_and_bytes_mode_mtime_unchanged,existingDonorDeviations:governance.errors};
 report.gates={CFG01:true,CFG02:true,CFG03:true,CFG04:true,CFG05:true};report.experienceReady=true;report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};process.exitCode=1;}
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['AGENTS.md','README.md','package.json','docs/PROJECT.md','docs/CURRENT.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/DECISIONS.md']);report.sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))]));
writeFileSync(out,JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,gates:report.gates,error:report.error?.message??null}));
