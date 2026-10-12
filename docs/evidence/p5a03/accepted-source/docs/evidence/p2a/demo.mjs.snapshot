import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { contextFixture, material, reference } from '../../../tests/context-fixture.mjs';
import { facts, contentBytes } from '../../../tests/p0d-support.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { Core } from '../../../src/core.mjs';

const cleanup=[],t={after:f=>cleanup.push(f)},parent=realpathSync(mkdtempSync(join(tmpdir(),'p2a-demo-'))),scenarios=[];
try {
  for(const count of [0,60]) {
    const s=await contextFixture(t,count),first=s.selected[0];
    const summary=s.revision(s.object('Document','合成邻集摘要'),'合成摘要：甲抵达车站。',[],[{objectId:first.objectId,revisionId:first.revisionId,role:'summary-source'}]);
    const p=structuredClone(s.request);
    p.materials.push(material(s,first,'adopted',{type:'excerpt',reason:'合成明确选段',start:0,length:8}),
      material(s,first,'adopted',{type:'summary',reason:'合成显式摘要',reference:reference(s,summary)}),
      material(s,s.candidate,'exploration'),material(s,first,'adopted',{type:'omit',reason:'合成明确省略重复全文'}));
    const c=s.command('createContextSnapshot',p),receipt=s.core.execute(c);
    const snapshot=s.query('contextSnapshot',{snapshotId:receipt.snapshotId});
    assert.equal(snapshot.preparationStatus,'prepared');assert.equal(snapshot.executionPermission,'none');
    await s.adopt(s.candidate.objectId,s.candidate.revisionId);
    const next=structuredClone(p);next.delegation.contract.revision='2';next.delegation.contract.text='合成上游合同调整后依据';next.delegation.overrides[0].revision='2';
    next.materials[0]=material(s,s.candidate);next.prompt.version='2';
    const nextReceipt=s.core.execute(s.command('createContextSnapshot',next));
    assert.equal(s.query('contextSnapshot',{snapshotId:nextReceipt.snapshotId}).preparationStatus,'blocked'); // Old adopted duplicates are now stale.
    assert.deepEqual(new Core(s.root).query({projectId:s.projectId,type:'contextSnapshot',snapshotId:receipt.snapshotId}),snapshot);
    assert.deepEqual(s.core.execute(c),receipt);
    const requests=[{type:'project'},{type:'episodes'},{type:'documents'},{type:'contextSnapshots'},
      ...[receipt,nextReceipt].flatMap(r=>[{type:'contextSnapshot',snapshotId:r.snapshotId},{type:'rebuildContext',snapshotId:r.snapshotId}]),
      ...s.scripts.map(r=>({type:'revision',revisionId:r.revisionId})),
      ...s.scripts.map(r=>({type:'workspaceDocument',branchId:s.branch,objectId:r.objectId})),
      {type:'revision',revisionId:summary.revisionId}];
    const queries=requests.map(q=>{const query={projectId:s.projectId,...q};return {query,result:s.core.query(query)};});
    const directory=join(s.root,s.projectId),before=facts(directory),blobs=contentBytes(directory);
    const expectedFile=join(parent,`expected-${count}.json`),backup=join(parent,`backup-${count}`);
    writeFileSync(expectedFile,JSON.stringify({projectId:s.projectId,tables:before,blobs,queries}),{flag:'wx'});
    const manifest=createBackup({root:s.root,projectId:s.projectId,destination:backup});
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))`;
    const args=['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),backup,join(parent,`restored-${count}`),realpathSync(directory),expectedFile];
    const child=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:8*1024*1024});
    const raw={command:['sandbox-exec',...args],exitCode:child.status,stdout:child.stdout,stderr:child.stderr,error:child.error?.message??null};
    scenarios.push({episodeCount:count,selectedEpisodeIds:p.episodeIds,request:p,receipt,nextReceipt,snapshot,
      totalScriptBodies:s.scripts.length,selectedScriptBodies:s.selected.length,schemaVersion:manifest.schemaVersion,isolation:raw});
    assert.equal(child.status,0,JSON.stringify(raw));
    assert.deepEqual(facts(directory),before);assert.deepEqual(contentBytes(directory),blobs);
  }
  console.log(JSON.stringify({passed:true,scope:'P2a synthetic input preparation and OS-isolated full recovery; no model session, execution or network',scenarios},null,2));
} catch(e) {
  console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,code:e.code??null}},null,2));process.exitCode=1;
} finally {for(const f of cleanup.reverse())f();rmSync(parent,{recursive:true,force:true});}
