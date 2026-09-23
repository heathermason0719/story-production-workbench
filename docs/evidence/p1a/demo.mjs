import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setup } from '../../../tests/p0b-support.mjs';
import { facts, contentBytes } from '../../../tests/p0d-support.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { Core } from '../../../src/core.mjs';

const cleanup=[],t={after:f=>cleanup.push(f)};
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p1a-demo-')));
const results=[];
try {
  for(const count of [0,60]) {
    const s=setup(t), episodes=[],scripts=[], revisions=[];
    const sessions=s.members.map(m=>s.core.openReviewSession(s.projectId,m.actorId));
    const edit=(objectId,text,member=0)=>{
      const head=s.query('branchObject',{branchId:s.branch,objectId}).head;
      const r=s.core.executeHumanRevision(s.command('createRevision',{objectId,branchId:s.branch,parentRevisionIds:head?[head]:[],expectedHead:head,content:{schema:'text/v1',text},inputs:[]}),sessions[member]);
      revisions.push(r);return r;
    };
    for(const purpose of ['reference','intent','setting','outline']) {
      const d=s.core.execute(s.command('createDocument',{name:'创作资料',purpose,episodeId:null}));
      edit(d.objectId,purpose+' 合成资料');
    }
    for(let i=0;i<Math.max(1,count);i++) {
      const episodeId=count?s.core.execute(s.command('createEpisode',{name:'第'+(i+1)+'集',position:i+1})).objectId:null;
      if(episodeId) episodes.push(episodeId);
      const d=s.core.execute(s.command('createDocument',{name:'相同剧本标题',purpose:'script',episodeId}));
      scripts.push(d);edit(d.objectId,'合成剧本 '+(i+1),i%2);
    }
    const target=scripts[count?11:0], a=revisions.find(r=>r.objectId===target.objectId);
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:target.objectId}).selection,null);
    await s.adopt(target.objectId,a.revisionId);
    const b=edit(target.objectId,'人工返修稿',a.author.actorId===s.members[0].actorId?1:0);
    assert.notEqual(a.author.actorId,b.author.actorId);
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:target.objectId}).selection,a.revisionId);
    s.core.execute(s.command('previewRevision',{branchId:s.branch,objectId:target.objectId,revisionId:b.revisionId}));
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:target.objectId}).selection,a.revisionId);
    await s.adopt(target.objectId,b.revisionId,s.branch,1);
    await s.human('setLock',{branchId:s.branch,objectId:target.objectId,revisionId:b.revisionId,expectedSelection:2,locked:true,reason:'合成锁定'});
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:target.objectId}).locked,true);
    await s.human('setLock',{branchId:s.branch,objectId:target.objectId,revisionId:b.revisionId,expectedSelection:3,locked:false,reason:'合成解锁'});
    await s.adopt(target.objectId,a.revisionId);
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:target.objectId}).selection,a.revisionId);
    const fork=s.core.execute(s.command('createBranch',{name:'探索',fromBranchId:s.branch,expectedSourceVersion:s.query('branch',{branchId:s.branch}).version}));
    const c=s.core.executeHumanRevision(s.command('createRevision',{objectId:target.objectId,branchId:fork.branchId,parentRevisionIds:[b.revisionId],expectedHead:b.revisionId,content:{schema:'text/v1',text:'分叉探索候选'},inputs:[]}),sessions[0]);
    revisions.push(c);
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:target.objectId}).head,b.revisionId);
    assert.equal(s.query('branchObject',{branchId:fork.branchId,objectId:target.objectId}).selection,a.revisionId);
    if(count) {
      const before=s.query('episodes'), otherDocs=s.query('documents').filter(d=>d.objectId!==target.objectId);
      const ep=s.query('episode',{objectId:episodes[11]});
      s.core.execute(s.command('orderEpisode',{objectId:ep.objectId,position:61},{expectedVersion:ep.version}));
      s.core.execute(s.command('organizeDocument',{objectId:target.objectId,purpose:'script',episodeId:episodes[12]},{expectedVersion:target.version}));
      assert.deepEqual(s.query('episodes').filter(e=>e.objectId!==ep.objectId),before.filter(e=>e.objectId!==ep.objectId));
      assert.deepEqual(s.query('documents').filter(d=>d.objectId!==target.objectId),otherDocs);
    }
    assert.equal(s.query('episodes').length,count);
    assert.equal(s.query('objects',{kind:'Episode'}).length,count);
    const requests=[{type:'project'},{type:'episodes'},{type:'documents'},
      ...revisions.map(r=>({type:'revision',revisionId:r.revisionId})),
      ...['branchObject','selectionHistory','reviewHistory'].map(type=>({type,branchId:s.branch,objectId:target.objectId}))];
    const queries=requests.map(q=>{const query={projectId:s.projectId,...q};return {query,result:new Core(s.root).query(query)};});
    const directory=join(s.root,s.projectId), before=facts(directory), blobs=contentBytes(directory);
    const expected={projectId:s.projectId,tables:before,blobs,queries},expectedFile=join(parent,'expected-'+count+'.json');
    writeFileSync(expectedFile,JSON.stringify(expected));
    const backup=join(parent,'backup-'+count), manifest=createBackup({root:s.root,projectId:s.projectId,destination:backup});
    assert.deepEqual(facts(directory),before);assert.deepEqual(contentBytes(directory),blobs);
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))`;
    const child=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),backup,join(parent,'restored-'+count),realpathSync(directory),expectedFile],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000});
    assert.equal(child.status,0,child.stderr);
    results.push({scenario:count?'60-episode serial':'short film without episodes',episodeCount:count,
      documents:queries.find(x=>x.query.type==='documents').result,authors:[a.author,b.author],
      selectionAfterRollback:a.revisionId,independentFork:c.revisionId,
      isolation:JSON.parse(child.stdout),schemaVersion:manifest.schemaVersion,sourceFactsAndBytesUnchanged:true});
  }
  console.log(JSON.stringify({passed:true,scope:'P1a local synthetic contracts, not UI or real production capacity',results},null,2));
} finally {for(const f of cleanup.reverse()) f();rmSync(parent,{recursive:true,force:true});}
