import { assert, invoke } from '../../../tests/support.mjs';
import { setup } from '../../../tests/p0b-support.mjs';
import { richFixture, facts, contentBytes, digest } from '../../../tests/p0d-support.mjs';
import { newId } from '../../../src/core.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { mkdtempSync, realpathSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const cleanup=[], t={after:f=>cleanup.push(f)};
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p0-combined-')));
try {
  const s=setup(t), fixture=await richFixture(s);
  const source={namespace:newId(),sourceProject:'shared-old-project',sourceSnapshot:'one',format:'legacy-json-v1',
    files:[{sourceKey:'export',path:'合成-v1-export.json',content:readFileSync(new URL('../bridge/synthetic-export.json',import.meta.url),'utf8')}]};
  const plan=s.query('dryRunImport',{branchId:s.branch,source});
  assert.equal(plan.canImport,true);
  const requests=Array.from({length:20},()=>s.command('importLegacy',{branchId:s.branch,source,expectedPlanHash:plan.planHash}));
  const imports=await Promise.all(requests.map(c=>invoke(s.root,'command',c)));
  assert.ok(imports.every(r=>r.status===0),JSON.stringify(imports));
  const receipt=imports[0].body.result;
  assert.ok(imports.every(r=>r.body.result.receiptId===receipt.receiptId));
  assert.deepEqual((await invoke(s.root,'command',requests[0])).body.result,receipt);
  const secondProject=newId();
  const execute=(type,payload)=>s.core.execute({...s.command(type,payload),projectId:secondProject});
  execute('createProject',{name:'第二个-v1-项目'});
  const {branchId}=execute('createBranch',{name:'主线',fromBranchId:null,expectedSourceVersion:null});
  const q=(type,args={})=>s.core.query({projectId:secondProject,type,...args});
  const other=execute('importLegacy',{branchId,source,expectedPlanHash:q('dryRunImport',{branchId,source}).planHash});
  assert.ok(other.mappings.every(m=>!receipt.mappings.some(a=>a.objectId===m.objectId)));
  assert.throws(()=>q('object',{objectId:receipt.mappings[0].objectId}),e=>e.code==='OBJECT_NOT_FOUND');
  assert.throws(()=>q('sourceArtifact',{artifactId:receipt.artifacts[0].artifactId}),e=>e.code==='IMPORT_NOT_FOUND');
  const secondBefore=facts(join(s.root,secondProject));
  const fenced=structuredClone(source);fenced.sourceSnapshot='fenced';
  fenced.files[0]={...source.files[0],sourceKey:'markdown',path:'export.md',content:'```json\n'+source.files[0].content+'\n```'};
  const md=s.core.execute(s.command('importLegacy',{branchId:s.branch,source:fenced,expectedPlanHash:s.query('dryRunImport',{branchId:s.branch,source:fenced}).planHash}));
  assert.deepEqual(md.mappings.map(m=>m.objectId),receipt.mappings.map(m=>m.objectId));
  const bad=structuredClone(source);bad.files[0].content='{broken';
  const rejection=s.query('dryRunImport',{branchId:s.branch,source:bad});
  assert.equal(rejection.canImport,false);
  assert.ok(rejection.diagnostics.some(d=>d.severity==='error'&&d.path==='合成-v1-export.json'));
  const sameNumber={namespace:newId(),sourceProject:'writer',sourceSnapshot:'ambiguous',format:'writer-text',files:[
    {sourceKey:'a',path:'story-v1-a.md',documentKey:'script',version:1,episodeNumber:null,content:'甲稿'},
    {sourceKey:'b',path:'story-v1-b.md',documentKey:'script',version:1,episodeNumber:null,content:'乙稿'}]};
  const conflict=s.query('dryRunImport',{branchId:s.branch,source:sameNumber});
  assert.equal(conflict.canImport,false);
  const objectId=s.object(), a=s.revision(objectId,'采用竞争甲稿'), b=s.revision(objectId,'采用竞争乙稿',[a.revisionId]);
  const signed=[];
  for(const [member,r] of [a,b].entries()) {
    const payload={branchId:s.branch,objectId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'合成成员决定'};
    await s.human('approveRevision',payload,member);
    const c=s.command('adoptRevision',payload),session=s.core.openReviewSession(s.projectId,s.members[member].actorId);
    signed.push({...c,approvalToken:await s.core.confirmReview(c,session)});
  }
  const adopted=await Promise.all(signed.map(c=>invoke(s.root,'command',c)));
  assert.deepEqual(adopted.map(r=>r.status).sort(),[0,1]);
  assert.equal(adopted.find(r=>r.status===1).body.error.code,'SELECTION_CONFLICT');
  assert.equal(s.query('selectionHistory',{branchId:s.branch,objectId}).length,1);
  assert.equal(s.query('revision',{revisionId:fixture.a.revisionId}).content.text,'第一稿，保留所有历史');
  assert.equal(s.query('project').name,'合成-v1-作品');
  const expected={projectId:s.projectId,tables:facts(fixture.directory),blobs:contentBytes(fixture.directory)};
  const sourceDatabaseHash=digest(readFileSync(join(fixture.directory,'metadata.sqlite')));
  const backup=join(parent,'backup'),manifest=createBackup({root:s.root,projectId:s.projectId,destination:backup});
  assert.equal(digest(readFileSync(join(fixture.directory,'metadata.sqlite'))),sourceDatabaseHash);
  assert.deepEqual(facts(fixture.directory),expected.tables);
  assert.deepEqual(contentBytes(fixture.directory),expected.blobs);
  assert.deepEqual(facts(join(s.root,secondProject)),secondBefore);
  const oracle=join(parent,'expected.json');writeFileSync(oracle,JSON.stringify(expected));
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))`;
  const restored=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),
    backup,join(parent,'restored'),realpathSync(fixture.directory),oracle],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000});
  assert.equal(restored.status,0,restored.stderr);
  const isolation=JSON.parse(restored.stdout);
  assert.equal(isolation.allFactsAndBytesEqual,true);
  console.log('P0_COMBINED='+JSON.stringify({passed:true,gates:{
    AC01:{sameLegacyIdsInTwoProjects:true,foreignObjectAndArtifactRejected:true,otherProjectUnchanged:true},
    AC02:{specialNamePreserved:true,oldBodyPreserved:true,sameVersionConflict:conflict.diagnostics,twoAuthorsOneSelection:true},
    AC03:{jsonAndFencedSameObjects:true,malformedDiagnostics:rejection.diagnostics,scope:'Other A/B and semantic negative cases are exercised by the full suite.'},
    AC04:{concurrentImports:20,oneReceiptAndMapping:true,commandReplay:true},
    AC13:{sourceDatabaseHash,sourceFactsAndBytesUnchanged:true,isolation}},
    restoredBlobCount:manifest.blobs.length,scope:'P0 local text/domain contracts only; no AI, media, UI, task execution or real creator acceptance.'}));
} finally {for(const f of cleanup.reverse()) f();rmSync(parent,{recursive:true,force:true});}
