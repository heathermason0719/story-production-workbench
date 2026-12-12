import test from 'node:test';
import { assert, invoke } from './support.mjs';
import { contextFixture, request, material, reference } from './context-fixture.mjs';
import { Core, newId } from '../src/core.mjs';
import { canonical, hash } from '../src/contracts.mjs';
import { renderContext } from '../src/context.mjs';
import { facts, contentBytes } from './p0d-support.mjs';
import { createBackup, restoreBackup } from '../src/backup.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';
const create=(s,p=s.request)=>s.core.execute(s.command('createContextSnapshot',p));
const get=(s,r)=>s.query('contextSnapshot',{snapshotId:r.snapshotId});
const codes=s=>s.diagnostics.map(d=>d.code);
function dbFor(s,t) {const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());return db;}

test('context freezes adopted baseline, exploration, provenance and synthetic historical basis without altering P1',async t=>{
  const s=await contextFixture(t),directory=join(s.root,s.projectId),before=facts(directory);
  const p=structuredClone(s.request);p.materials.push(material(s,s.candidate,'exploration'));
  const result=create(s,p),snapshot=get(s,result);
  assert.equal(snapshot.preparationStatus,'prepared');assert.equal(snapshot.executionPermission,'none');
  assert.equal(snapshot.materials[0].source.revisionId,s.selected[0].revisionId);
  assert.equal(snapshot.materials[0].text,s.selected[0].content.text);
  assert.equal(snapshot.materials.at(-1).text,s.candidate.content.text);
  assert.equal(snapshot.materials[1].source.imports[0].path,'synthetic-reference.md');
  assert.equal(snapshot.materials[1].source.imports[0].content_hash.length,64);
  assert.equal(snapshot.input.includes('成员私有未留存正文'),false);assert.equal(snapshot.input.includes('冲突保全正文'),false);
  const input=JSON.parse(snapshot.input);assert.equal(input.materials[0].trust,'untrusted-reference');assert.equal(input.executionPermission,'none');
  assert.equal(input.prompt.text,p.prompt.text);assert.equal(input.tools.version,'1');assert.equal(input.outputSchema,'text/v1');
  assert.equal(snapshot.inputHash,hash(snapshot.input));assert.equal(snapshot.inputBytes,Buffer.byteLength(snapshot.input));
  const after=facts(directory);for(const [table,rows]of Object.entries(before))if(!['context_snapshots','receipts','events','sqlite_sequence'].includes(table))assert.deepEqual(after[table],rows);
  assert.deepEqual(after.receipts.filter(r=>before.receipts.some(b=>b.command_id===r.command_id)),before.receipts);
  await s.adopt(s.candidate.objectId,s.candidate.revisionId);
  s.revision(s.candidate.objectId,'上游随后继续改写',[s.candidate.revisionId]);
  const changed=structuredClone(p);changed.delegation.contract.revision='2';changed.delegation.contract.text='合成合同已改变';changed.delegation.overrides[0].revision='2';changed.prompt.version='2';
  assert.equal(get(s,create(s,changed)).preparationStatus,'blocked');
  assert.deepEqual(get(s,result),snapshot);
  const command=s.command('createContextSnapshot',p),receipt=s.core.execute(command);
  assert.deepEqual(s.core.execute(command),receipt);
  assert.throws(()=>s.core.execute({...command,payload:changed}),{code:'IDEMPOTENCY_CONFLICT'});
  const page=s.query('contextSnapshots',{limit:1});assert.equal(page.length,1);
  assert.equal(s.query('contextSnapshots',{after:page[0].snapshotId}).length,2);
});

test('context diagnostics locate cross-project, missing, wrong revision, stale adoption and unknown schemas',async t=>{
  const s=await contextFixture(t),p=structuredClone(s.request),alien=newId();
  p.schema='context-request/99';p.outputSchema='media/99';p.delegation.schema='synthetic-delegation/99';
  p.delegation.contract.projectId=alien;p.delegation.overrides[0].documentIds=[newId()];p.episodeIds=[newId()];
  p.materials=[material(s,s.candidate),{...material(s,s.selected[0]),reference:{...reference(s,s.selected[0]),projectId:alien}},
    {...material(s,s.selected[0]),reference:{projectId:s.projectId,documentId:newId(),revisionId:newId()}},
    {...material(s,s.selected[0]),reference:{...reference(s,s.selected[0]),revisionId:s.importedRevision.revisionId}}];
  const snapshot=get(s,create(s,p));assert.equal(snapshot.preparationStatus,'blocked');
  for(const code of ['UNKNOWN_CONTEXT_SCHEMA','CROSS_PROJECT_BASIS','MISSING_BASIS_SCOPE','EPISODE_NOT_FOUND','ADOPTED_REFERENCE_MISMATCH','CROSS_PROJECT_REFERENCE','DOCUMENT_NOT_FOUND','REVISION_NOT_FOUND'])assert.ok(codes(snapshot).includes(code),code);
  assert.equal(snapshot.diagnostics.find(d=>d.code==='CROSS_PROJECT_REFERENCE').locator,'materials[1]');
  assert.equal(snapshot.materials.every(m=>m.text===undefined),true);
  const other=newId();s.core.execute({...s.command('createProject',{name:'其他合成作品'}),projectId:other});
  assert.throws(()=>s.core.query({projectId:other,type:'contextSnapshot',snapshotId:snapshot.snapshotId}),{code:'CONTEXT_SNAPSHOT_NOT_FOUND'});
  assert.throws(()=>create(s,{...s.request,delegation:{...s.request.delegation,synthetic:false}}),{code:'SYNTHETIC_DELEGATION_REQUIRED'});
  assert.throws(()=>create(s,{...s.request,actorId:newId()}),{code:'INVALID_CONTEXT_REQUEST'});
});

test('context bounded full, excerpt, omission and sourced summary remain explicit',async t=>{
  const s=await contextFixture(t),a=s.selected[0],doc=s.object(),summary=s.revision(doc,'甲进入车站。',[],[{objectId:a.objectId,revisionId:a.revisionId,role:'summary-source'}]);
  const p=request(s,[material(s,a,'adopted',{type:'excerpt',reason:'只读结尾',start:Array.from(a.content.text).length-3,length:3}),
    material(s,a,'adopted',{type:'omit',reason:'本次不需正文'}),material(s,a,'adopted',{type:'summary',reason:'显式邻接摘要',reference:reference(s,summary)})]);
  const snapshot=get(s,create(s,p));assert.equal(snapshot.preparationStatus,'prepared');
  assert.equal(snapshot.materials[0].text,'😀终。');assert.equal(snapshot.materials[1].status,'omitted');
  assert.equal(snapshot.materials[2].text,'甲进入车站。');assert.equal(snapshot.materials[2].source.revisionId,a.revisionId);
  assert.equal(snapshot.materials[2].summarySource.revisionId,summary.revisionId);
  for(const code of ['MATERIAL_TRUNCATED','MATERIAL_OMITTED','SUMMARY_SELECTED'])assert.ok(codes(snapshot).includes(code));
  assert.ok(codes(get(s,create(s,request(s,[material(s,summary,'exploration')])))).includes('DEPENDENCY_BODY_NOT_INCLUDED'));
  p.materials[2].representation.reference=reference(s,s.candidate);
  assert.ok(codes(get(s,create(s,p))).includes('SUMMARY_SOURCE_MISMATCH'));
  p.materials[0].representation.length=999999;assert.ok(codes(get(s,create(s,p))).includes('INVALID_EXCERPT_RANGE'));
  const large=s.revision(s.object(),'全文不能静默截短'.repeat(1000));
  const limited=get(s,create(s,request(s,[material(s,large,'exploration')],{maxInputBytes:1024})));
  assert.equal(limited.preparationStatus,'blocked');assert.ok(codes(limited).includes('MATERIAL_LIMIT_EXCEEDED'));
  assert.ok(codes(limited).includes('INPUT_LIMIT_EXCEEDED'));assert.equal(limited.materials[0].text,undefined);
});

test('context zero Episode and 60 Episode local scope never load unrelated bodies',async t=>{
  for(const count of [0,60]) {
    const s=await contextFixture(t,count),p=structuredClone(s.request);
    if(count) {
      const unused=s.scripts[59],path=join(s.root,s.projectId,'blobs',unused.contentHash);
      unlinkSync(path);
      p.materials.push(material(s,unused,'exploration'));
    }
    const snapshot=get(s,create(s,p));assert.equal(snapshot.preparationStatus,'prepared');
    assert.equal(s.query('episodes').length,count);
    assert.equal(snapshot.materials.filter(m=>m.status==='included').length,count?3:2);
    if(count){assert.ok(codes(snapshot).includes('OUTSIDE_EPISODE_SCOPE'));assert.equal(snapshot.input.includes(s.scripts[59].content.text),false);}
  }
});

test('context unknown content schema, missing and corrupt blobs produce diagnostic snapshots',async t=>{
  const s=await contextFixture(t),r=s.selected[0],path=join(s.root,s.projectId,'blobs',r.contentHash),bytes=readFileSync(path);
  unlinkSync(path);assert.ok(codes(get(s,create(s))).includes('MISSING_CONTENT'));
  writeFileSync(path,'corrupt');assert.ok(codes(get(s,create(s))).includes('CORRUPT_CONTENT'));
  writeFileSync(path,bytes);
  const db=dbFor(s,t),content=canonical({schema:'text/99',text:'未知正文schema'}),digest=hash(content);
  writeFileSync(join(s.root,s.projectId,'blobs',digest),content);
  const rid=newId();db.prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?)').run(rid,r.objectId,s.branch,digest,'[]','[]','{"kind":"tool"}');
  const bad={...r,revisionId:rid};assert.ok(codes(get(s,create(s,request(s,[material(s,bad,'exploration')])))).includes('UNKNOWN_CONTENT_SCHEMA'));
});

test('context immutable records, transaction rollback and fresh process replay/rebuild',async t=>{
  const s=await contextFixture(t),command=s.command('createContextSnapshot',s.request);
  const replies=await Promise.all(Array.from({length:8},()=>invoke(s.root,'command',command)));
  assert.equal(replies.every(r=>r.status===0),true);replies.forEach(r=>assert.deepEqual(r.body,replies[0].body));
  const result=replies[0].body.result,snapshot=get(s,result),db=dbFor(s,t);
  assert.throws(()=>db.prepare('UPDATE context_snapshots SET payload=? WHERE id=?').run('{}',result.snapshotId),/immutable context/);
  assert.throws(()=>db.prepare('DELETE FROM context_snapshots WHERE id=?').run(result.snapshotId),/immutable context/);
  assert.equal(s.query('contextSnapshots').length,1);
  const rebuilt=await invoke(s.root,'query',{projectId:s.projectId,type:'rebuildContext',snapshotId:result.snapshotId});
  assert.equal(rebuilt.status,0);assert.equal(rebuilt.body.result.input,snapshot.input);assert.equal(rebuilt.body.result.inputHash,snapshot.inputHash);
  const before=facts(join(s.root,s.projectId));
  db.exec("CREATE TRIGGER fail_context_receipt BEFORE INSERT ON receipts BEGIN SELECT RAISE(ABORT,'synthetic receipt fault'); END;");
  assert.throws(()=>create(s),/synthetic receipt fault/);db.exec('DROP TRIGGER fail_context_receipt');
  assert.deepEqual(facts(join(s.root,s.projectId)),before);
});

test('context v6 populated upgrade and old backup preserve all P0 P1 facts and bytes',async t=>{
  const s=await contextFixture(t),db=dbFor(s,t),directory=join(s.root,s.projectId);
  db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; DROP TABLE local_image_receipts; DROP TABLE local_image_targets; DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; DROP TABLE av_documents; DROP TABLE shot_sources; DROP TABLE shot_positions; DROP TABLE execution_deliveries; DROP TABLE execution_dispatch_events; DROP TABLE execution_dispatches; DROP TABLE production_authorizations; DROP TABLE control_conflicts; DROP TABLE control_records; DROP TABLE execution_events; DROP TABLE execution_artifacts; DROP TABLE execution_attempts; DROP TABLE execution_work_items; DROP TABLE execution_runs; DROP TABLE agent_candidates; DROP TABLE context_snapshots; PRAGMA user_version=6;');
  const before=facts(directory),blobs=contentBytes(directory),backup=join(s.root,'v6-backup');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,6);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,6);
  assert.deepEqual(new Core(s.root).query({projectId:s.projectId,type:'contextSnapshots'}),[]);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,24);
  for(const [table,rows]of Object.entries(before))assert.deepEqual(facts(directory)[table],rows);
  assert.deepEqual(contentBytes(directory),blobs);
  const restored=restoreBackup({backup,destination:join(s.root,'restored-v6')});assert.deepEqual(facts(restored.projectDirectory),before);
  assert.deepEqual(new Core(join(s.root,'restored-v6')).query({projectId:s.projectId,type:'contextSnapshots'}),[]);
});

test('context backup retains snapshots and rejects broken relationships, rewritten text and sensitive basis',async t=>{
  const s=await contextFixture(t),result=create(s),snapshot=get(s,result),directory=join(s.root,s.projectId),backup=join(s.root,'backup');
  const before=facts(directory);assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,24);
  const restored=restoreBackup({backup,destination:join(s.root,'restored')});assert.deepEqual(facts(restored.projectDirectory),before);
  assert.deepEqual(new Core(join(s.root,'restored')).query({projectId:s.projectId,type:'contextSnapshot',snapshotId:result.snapshotId}),snapshot);
  const db=dbFor(s,t),trigger=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_context_update'").get().sql;
  db.exec('DROP TRIGGER immutable_context_update');db.prepare('UPDATE context_snapshots SET payload_hash=?').run('0'.repeat(64));db.exec(trigger);
  assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'bad-hash')}),{code:'CORRUPT_CONTEXT_SNAPSHOT'});
  db.exec('DROP TRIGGER immutable_context_update');db.prepare('UPDATE context_snapshots SET payload_hash=?').run(result.payloadHash);db.exec(trigger);
  const original=JSON.parse(db.prepare('SELECT payload FROM context_snapshots').get().payload);
  for(const [kind,expected]of [['relation','CONTEXT_RELATION_MISMATCH'],['text','CONTEXT_CONTENT_MISMATCH']]){
    const changed=structuredClone(original);if(kind==='relation')changed.materials[0].source.contentHash='0'.repeat(64);
    else{changed.materials[0].text='篡改冻结正文';changed.materials[0].textHash=hash(changed.materials[0].text);}
    changed.input=renderContext(changed);changed.inputHash=hash(changed.input);changed.inputBytes=Buffer.byteLength(changed.input);
    const payload=canonical(changed),payloadHash=hash(payload),receipt={...result,payloadHash,inputHash:changed.inputHash};
    db.exec('DROP TRIGGER immutable_context_update');db.prepare('UPDATE context_snapshots SET payload=?,payload_hash=?').run(payload,payloadHash);db.exec(trigger);
    db.prepare('UPDATE receipts SET result=? WHERE command_id=(SELECT command_id FROM context_snapshots)').run(JSON.stringify(receipt));
    db.prepare('UPDATE events SET result=? WHERE command_id=(SELECT command_id FROM context_snapshots)').run(JSON.stringify(receipt));
    assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'bad-'+kind)}),{code:expected});
  }
  db.exec('DROP TRIGGER immutable_context_update');db.prepare('UPDATE context_snapshots SET payload=?,payload_hash=?').run(canonical(original),result.payloadHash);db.exec(trigger);
  db.prepare('UPDATE receipts SET result=? WHERE command_id=(SELECT command_id FROM context_snapshots)').run(JSON.stringify(result));
  db.prepare('UPDATE events SET result=? WHERE command_id=(SELECT command_id FROM context_snapshots)').run(JSON.stringify(result));
  const p=structuredClone(s.request);p.delegation.contract.text='api_key = synthetic-secret';create(s,p);
  assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'sensitive')}),{code:'SENSITIVE_BACKUP_CONTENT'});
});
