import assert from 'node:assert/strict';
import { mkdtempSync,realpathSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { controlledFixture } from '../../../tests/control-fixture.mjs';
import { richFixture, facts, contentBytes } from '../../../tests/p0d-support.mjs';
import { createBackup } from '../../../src/backup.mjs';

const parent=realpathSync(mkdtempSync(join(tmpdir(),'p3a-recovery-'))),cleanup=[],scenarios=[];
try {
  for(const serial of [false,true]) {
    const s=controlledFixture({after:f=>cleanup.push(f)});
    const rich=await richFixture(s);
    const episode=serial?s.core.execute(s.command('createEpisode',{name:'合成第12集',position:12})):null;
    if(serial) {const other=s.core.execute(s.command('createEpisode',{name:'合成第13集',position:13}));s.core.execute(s.command('createDocument',{name:'不选的邻集',purpose:'script',episodeId:other.objectId}));}
    const doc=s.core.execute(s.command('organizeDocument',{objectId:s.docs[0],purpose:'script',episodeId:episode?.objectId??null},{expectedVersion:1}));
    const run=s.start(s.docs[0],1),attempt=s.claim(run);s.submit(attempt);const candidate=s.deliver(attempt,'P3a 合成剧本😀。第二段保留。');
    await s.adopt(s.docs[0],candidate.revisionId);
    const rev=s.query('revision',{revisionId:candidate.revisionId});
    const legacy=serial?s.core.execute(s.command('createObject',{kind:'Shot',name:'旧Episode镜头',parentId:episode.objectId})):null;
    assert.equal(s.query('episodes').length,serial?2:0);
    const source={documentId:doc.objectId,documentVersion:doc.version,revisionId:rev.revisionId,contentHash:rev.contentHash,start:0,end:3,text:Array.from(rev.content.text).slice(0,3).join('')};
    const shotCommand=()=>s.command('createShot',{name:'合成局部镜头',displayNumber:1,episodeId:episode?.objectId??null,position:1,source});
    const directory=join(s.root,s.projectId);
    // Exercise populated old v10 packages with the original exact schema.
    const db=new DatabaseSync(join(directory,'metadata.sqlite'));db.exec('DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; DROP TABLE av_documents; DROP TABLE shot_sources; DROP TABLE shot_positions; PRAGMA user_version=10');db.close();
    for(const version of [10,11]) {
      let shot;
      if(version===11) {
        shot=s.core.execute(shotCommand());
        const next=s.revision(doc.objectId,'新head不改旧镜头',[rev.revisionId]);
        assert.deepEqual(s.query('shot',{objectId:shot.objectId}),shot);
        assert.deepEqual(s.query('inspectShotImpact',{revisionId:next.revisionId}),[]);
      }
      const requests=[{type:'revision',revisionId:rich.a.revisionId},{type:'revision',revisionId:rev.revisionId},{type:'importReceipt',receiptId:rich.receipt.receiptId},{type:'projectControl'},{type:'executionRun',runId:run.runId},...(shot?[{type:'shot',objectId:shot.objectId},{type:'inspectShotImpact',revisionId:rev.revisionId}]:[])];
      // Read v10 via read-only import query / already saved facts: a normal Core
      // query upgrades by contract, so record shared queries before downgrade below.
      const queries=requests.map(q=>({query:{projectId:s.projectId,...q},result:s.query(q.type,Object.fromEntries(Object.entries(q).filter(([k])=>k!=='type')))}));
      if(version===10) {const db=new DatabaseSync(join(directory,'metadata.sqlite'));db.exec('DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; DROP TABLE av_documents; DROP TABLE shot_sources; DROP TABLE shot_positions; PRAGMA user_version=10');db.close();}
      if(version===11) {const db=new DatabaseSync(join(directory,'metadata.sqlite'));db.exec('DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; DROP TABLE av_documents; PRAGMA user_version=11');db.close();}
      const expected={projectId:s.projectId,branchId:s.branch,head:shot?facts(directory).branch_objects.find(x=>x.branch_id===s.branch&&x.object_id===doc.objectId).head:rev.revisionId,legacyShotId:legacy?.objectId??null,
        tables:facts(directory),blobs:contentBytes(directory),queries,continueCommand:shotCommand()};
      // A legacy Episode can only bind a source from that same Episode.
      if(!serial) expected.legacyShotId=null;
      const key=`${serial?'serial':'short'}-v${version}`,expectedFile=join(parent,key+'.json'),backup=join(parent,key+'-backup');
      writeFileSync(expectedFile,JSON.stringify(expected),{flag:'wx'});
      const manifest=createBackup({root:s.root,projectId:s.projectId,destination:backup});assert.equal(manifest.schemaVersion,version);
      const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))`;
      const args=['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(parent,key+'-restored'),realpathSync(directory),expectedFile];
      const r=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:8*1024*1024});
      scenarios.push({serial,version,command:['sandbox-exec',...args],exitCode:r.status,stdout:r.stdout,stderr:r.stderr,error:r.error?.message??null});
      assert.equal(r.status,0,JSON.stringify(scenarios.at(-1)));assert.deepEqual(facts(directory),expected.tables);assert.deepEqual(contentBytes(directory),expected.blobs);
    }
    assert.deepEqual(s.core.execute(rich.importCommand),rich.receipt);
  }
  console.log(JSON.stringify({passed:true,scenarios,scope:'P3a synthetic old/new facts, OS isolated restore and continued Core writes; no model or media'},null,2));
} catch(e) {console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}
finally {cleanup.reverse().forEach(f=>f());rmSync(parent,{recursive:true,force:true});}
