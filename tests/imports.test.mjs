import test from 'node:test';
import { readFileSync, readdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { assert, invoke } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { Core, newId } from '../src/core.mjs';
import { DatabaseSync } from 'node:sqlite';
import { dropStoryRouteSchema } from './schema-fixture.mjs';

const bridge = readFileSync(new URL('../docs/evidence/bridge/synthetic-export.json', import.meta.url), 'utf8');
const source = (content = bridge) => ({ namespace:newId(),sourceProject:"legacy-project",sourceSnapshot:"snapshot-1", format:'legacy-json-v1', files:[{sourceKey:'script',path:'export.json',content}] });
const preview = (s, source) => s.query('dryRunImport',{branchId:s.branch,source});
const commit = (s, source, plan = preview(s,source)) => s.core.execute(s.command('importLegacy',{branchId:s.branch,source,expectedPlanHash:plan.planHash}));

// Detects dry-run side effects and import replay that allocates duplicate identities.
test('dry-run is read-only; bridge import reopens with original bytes and stable source mappings', t => {
  const s=setup(t), input=source(), before=s.query('events');
  const database=join(s.root,s.projectId,'metadata.sqlite');
  const bytes=readFileSync(database), files=readdirSync(join(s.root,s.projectId));
  const plan=preview(s,input);
  assert.equal(plan.canImport,true);
  assert.ok(plan.items.length>=10);
  assert.ok(plan.items.every(i=>i.action==='create'));
  assert.deepEqual(s.query('events'),before);
  assert.deepEqual(readFileSync(database),bytes);
  assert.deepEqual(readdirSync(join(s.root,s.projectId)),files);
  const first=commit(s,input,plan);
  assert.equal(first.mappings.length,plan.items.length);
  assert.equal(s.query('objects',{kind:'Episode'}).length,2);
  const shots=s.query('objects',{kind:'Shot'});
  assert.equal(shots.length,2);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:shots[0].objectId}).selection,null);
  const replayPlan=preview(s,input);
  assert.ok(replayPlan.items.every(i=>i.action==='reuse'));
  assert.deepEqual(commit(s,input,replayPlan),first);
  assert.equal(s.query('objects').length,plan.items.length);
  const reopened=new Core(s.root);
  assert.deepEqual(reopened.query({projectId:s.projectId,type:'importReceipt',receiptId:first.receiptId}),first);
  const artifact=s.query('sourceArtifact',{artifactId:first.artifacts[0].artifactId});
  assert.equal(artifact.content,bridge);
  const mapped=s.query('importMappings',{namespace:input.namespace,objectId:shots[0].objectId});
  assert.equal(mapped.length,1);
  assert.equal(mapped[0].objectId,shots[0].objectId);
});

// Detects stale preview use, semantic remapping and partial imports after validation failure.
test('stale plans, malformed sources and ambiguous source changes cannot write objects', t => {
  const s=setup(t), input=source(), plan=preview(s,input);
  s.object('Character','小林');
  assert.throws(()=>commit(s,input,plan),e=>e.code==='IMPORT_PLAN_STALE');
  const clash=preview(s,input);
  assert.equal(clash.canImport,false);
  assert.ok(clash.items.some(i=>i.action==='conflict'));
  const bad=source('{broken');
  const rejected=preview(s,bad);
  assert.equal(rejected.canImport,false);
  assert.ok(rejected.diagnostics.some(d=>d.severity==='error'&&d.path==='export.json'));
  assert.throws(()=>commit(s,bad,rejected),e=>e.code==='IMPORT_BLOCKED');
  assert.equal(s.query('objects').length,1);
});

test('writer explicit versions preserve names and old revisions without adopting or overwriting', async t => {
  const s=setup(t), input={namespace:newId(),sourceProject:"legacy-project",sourceSnapshot:"snapshot-1",format:'writer-text',files:[{sourceKey:'draft-1',path:'Story-v1-demo-剧本-v1-作者.md',content:'第一稿正文',documentKey:'script',version:1,episodeNumber:null}]};
  const first=commit(s,input), doc=first.mappings.find(m=>m.semanticType==='Document')??first.mappings[0];
  await s.adopt(doc.objectId,doc.revisionId);
  const next=structuredClone(input);
  next.files[0]={...next.files[0],sourceKey:'draft-2',path:'v2.md',version:2,content:'第二稿正文'};
  const plan=preview(s,next);
  assert.equal(plan.canImport,true);
  assert.ok(plan.items.some(i=>i.action==='create'&&i.objectId===doc.objectId));
  const second=commit(s,next,plan), mapped=second.mappings.find(m=>m.objectId===doc.objectId);
  assert.notEqual(mapped.revisionId,doc.revisionId);
  assert.deepEqual(s.query('revision',{revisionId:mapped.revisionId}).parentRevisionIds,[doc.revisionId]);
  assert.equal(s.query('revision',{revisionId:doc.revisionId}).content.text,'第一稿正文');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:doc.objectId}).selection,doc.revisionId);
  const overwritten=structuredClone(next); overwritten.files[0].content='偷换同号正文';
  assert.equal(preview(s,overwritten).canImport,false);
  assert.deepEqual(commit(s,input),first);
});

// Detects a duplicate identity race when callers use different command IDs for one import.
test('concurrent import requests share one durable receipt and one mapping set', async t => {
  const s=setup(t),input=source(),plan=preview(s,input);
  const requests=Array.from({length:8},()=>s.command('importLegacy',{branchId:s.branch,source:input,expectedPlanHash:plan.planHash}));
  const results=await Promise.all(requests.map(r=>invoke(s.root,'command',r)));
  assert.ok(results.every(r=>r.status===0),JSON.stringify(results));
  assert.equal(new Set(results.map(r=>r.body.result.receiptId)).size,1);
  assert.equal(s.query('objects').length,plan.items.length);
  assert.equal(s.query('importMappings',{namespace:input.namespace}).length,plan.items.length);
  const replay=await invoke(s.root,'command',requests[0]);
  assert.deepEqual(replay.body.result,results[0].body.result);
  const changed={...requests[0],payload:{...requests[0].payload,expectedPlanHash:'0'.repeat(64)}};
  assert.equal((await invoke(s.root,'command',changed)).body.error.code,'IDEMPOTENCY_CONFLICT');
});

// Detects partial source/mapping/revision facts when the enclosing event cannot be committed.
test('event failure rolls back the complete import; retry keeps immutable provenance', t => {
  const s=setup(t),input=source(),plan=preview(s,input);
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());
  db.exec("CREATE TRIGGER fail_import BEFORE INSERT ON events WHEN NEW.type='importLegacy' BEGIN SELECT RAISE(ABORT,'synthetic import event failure'); END;");
  assert.throws(()=>commit(s,input,plan),/synthetic import event failure/);
  for(const table of ['objects','revisions','source_artifacts','import_receipts','import_mappings','import_entities','import_namespaces']) {
    assert.equal(db.prepare(`SELECT count(*) n FROM ${table}`).get().n,0,table);
  }
  assert.deepEqual(preview(s,input),plan);
  db.exec('DROP TRIGGER fail_import');
  const result=commit(s,input,plan);
  for(const table of ['source_artifacts','import_receipts','import_mappings']) assert.throws(()=>db.exec(`DELETE FROM ${table}`),/immutable import/);
  const artifact=result.artifacts[0],path=join(s.root,s.projectId,'blobs',artifact.contentHash),bytes=readFileSync(path);
  writeFileSync(path,'changed');
  assert.throws(()=>s.query('sourceArtifact',{artifactId:artifact.artifactId}),e=>e.code==='CORRUPT_CONTENT');
  assert.throws(()=>preview(s,input),e=>e.code==='CORRUPT_CONTENT');
  unlinkSync(path);
  assert.throws(()=>s.query('sourceArtifact',{artifactId:artifact.artifactId}),e=>e.code==='MISSING_CONTENT');
  writeFileSync(path,bytes);
  assert.equal(s.query('sourceArtifact',{artifactId:artifact.artifactId}).content,input.files[0].content);
});

test('JSON and fenced Markdown retain both artifacts while reusing source identities', t => {
  const s=setup(t),input=source(),first=commit(s,input);
  const markdown=structuredClone(input);
  markdown.files[0]={sourceKey:'script-md',path:'export.md',content:`\`\`\`json\n${bridge}\n\`\`\`\n`};
  const plan=preview(s,markdown);
  assert.equal(plan.canImport,true);
  assert.ok(plan.items.every(i=>i.action==='reuse'));
  const second=commit(s,markdown,plan);
  assert.deepEqual(second.mappings.map(m=>m.objectId),first.mappings.map(m=>m.objectId));
  assert.notEqual(second.artifacts[0].artifactId,first.artifacts[0].artifactId);
  const edited=structuredClone(input),json=JSON.parse(bridge);
  json.episodes[0].scenes[0].shots[0].lines[1].content='未经映射的新对白';
  edited.files[0].content=JSON.stringify(json);
  assert.ok(preview(s,edited).items.some(i=>i.reason==='MAPPING_REVIEW_REQUIRED'));
  assert.throws(()=>commit(s,edited),e=>e.code==='IMPORT_BLOCKED');
  assert.equal(s.query('objects').length,first.mappings.length);
});

test('source identity is project scoped and namespace is bound to its explicit branch', t => {
  const a=setup(t),b=setup(t),input=source(),one=commit(a,input),two=commit(b,input);
  assert.notEqual(one.mappings[0].objectId,two.mappings[0].objectId);
  assert.throws(()=>b.query('sourceArtifact',{artifactId:one.artifacts[0].artifactId}),e=>e.code==='IMPORT_NOT_FOUND');
  assert.deepEqual(b.query('importMappings',{namespace:input.namespace,objectId:one.mappings[0].objectId}),[]);
  const other=a.core.execute(a.command('createBranch',{name:'另线',fromBranchId:null,expectedSourceVersion:null})).branchId;
  const plan=a.query('dryRunImport',{branchId:other,source:input});
  assert.equal(plan.canImport,false);
  assert.ok(plan.items.every(i=>i.reason==='NAMESPACE_BINDING_CONFLICT'));
});

test('dry-run does not migrate v2 storage; command upgrades without rewriting prior facts', t => {
  const s=setup(t),input=source();
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=OFF');
  db.exec(dropStoryRouteSchema);
  for(const table of ['creation_issue_actions','creation_issues','creation_plan_executions','creation_transfers','creation_plan_bindings','creation_plan_versions','creation_requests','revision_names','discussion_turns','discussion_threads','reused_media_receipts','reused_media_targets','edit_documents','local_audio_receipts','local_audio_targets','audio_receipts','audio_targets','audio_batches','video_receipts','video_targets','video_batches','local_image_receipts','local_image_targets','media_receipts','image_targets','image_batches','av_documents','shot_sources','shot_positions','execution_deliveries','execution_dispatch_events','execution_dispatches','production_authorizations','control_conflicts','control_records','execution_events','execution_artifacts','execution_attempts','execution_work_items','execution_runs','agent_candidates','context_snapshots','edit_conflicts','working_drafts','creative_directions','document_purposes','episode_positions','import_mappings','import_entities','import_receipts','source_artifacts','import_namespaces']) db.exec(`DROP TABLE ${table}`);
  db.exec('PRAGMA user_version=2');
  const prior=['projects','branches','receipts','events'].map(table=>JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all()));
  const plan=preview(s,input);
  assert.equal(plan.canImport,true);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,2);
  assert.deepEqual(['projects','branches','receipts','events'].map(table=>JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all())),prior);
  commit(s,input,plan);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,24);
  assert.equal(s.query('objects',{kind:'Episode'}).length,2);
});

test('writer revisions cannot silently move a document to another episode or overwrite local candidate heads', t => {
  const s=setup(t),input={namespace:newId(),sourceProject:"legacy-project",sourceSnapshot:"snapshot-1",format:'writer-text',files:[{sourceKey:'v1',path:'v1.md',content:'原稿',documentKey:'script',version:1,episodeNumber:1}]};
  const first=commit(s,input),doc=first.mappings.find(m=>m.semanticType==='WriterText');
  const moved=structuredClone(input);moved.files[0]={...moved.files[0],sourceKey:'v2',version:2,episodeNumber:2,content:'续稿'};
  assert.equal(preview(s,moved).canImport,false);
  assert.ok(preview(s,moved).items.some(i=>i.reason==='OBJECT_RELATION_CONFLICT'));
  const edited=s.revision(doc.objectId,'本地独立返修',[doc.revisionId]);
  moved.files[0].episodeNumber=1;
  const plan=preview(s,moved);
  assert.ok(plan.items.some(i=>i.reason==='IMPORTED_HEAD_CHANGED'));
  assert.throws(()=>commit(s,moved,plan),e=>e.code==='IMPORT_BLOCKED');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:doc.objectId}).head,edited.revisionId);
});

test('namespace cannot conceal another source project and distinct snapshots remain queryable', t => {
  const s=setup(t),input=source(),first=commit(s,input);
  const foreign={...input,sourceProject:'other-old-project'};
  const conflict=preview(s,foreign);
  assert.equal(conflict.canImport,false);
  assert.ok(conflict.items.every(i=>i.reason==='NAMESPACE_BINDING_CONFLICT'));
  const snapshot={...input,sourceSnapshot:'snapshot-2'},second=commit(s,snapshot);
  assert.notEqual(second.receiptId,first.receiptId);
  assert.notEqual(second.artifacts[0].artifactId,first.artifacts[0].artifactId);
  assert.deepEqual(second.mappings.map(m=>m.objectId),first.mappings.map(m=>m.objectId));
  assert.equal(second.sourceProject,'legacy-project');
  assert.equal(s.query('sourceArtifact',{artifactId:second.artifacts[0].artifactId}).sourceSnapshot,'snapshot-2');
});

test('A and B import ordered repeated dialogue as candidates with queryable line provenance', t => {
  for(const [format,content] of [
    ['legacy-text-a','# 第 1 集 · 《一》\n### 场景 1-1 · 屋(日 / 内)\n**镜 1【近景 · 3s】**\n[对白]甲：重复\n[对白]甲：重复\n[音效]门响'],
    ['legacy-text-b','【第1集：一】\n场景 1-1 屋 日 内\nbeat_0001 | 4s\n甲：重复\n甲：重复\n△关门']
  ]) {
    const s=setup(t),input={namespace:newId(),sourceProject:'text-fixture',sourceSnapshot:'v1',format,files:[{sourceKey:'script',path:'script.md',content}]};
    const plan=preview(s,input);assert.equal(plan.canImport,true);
    const result=commit(s,input,plan),shot=result.mappings.find(m=>m.semanticType==='Shot');
    const saved=JSON.parse(s.query('revision',{revisionId:shot.revisionId}).content.text);
    assert.deepEqual(saved.sourceLineOrder.filter(l=>l.type==='dialogue').map(l=>l.content),['重复','重复']);
    assert.equal(s.query('importMappings',{namespace:input.namespace,objectId:shot.objectId})[0].locator.line,3);
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:shot.objectId}).selection,null);
    assert.equal(s.query('sourceArtifact',{artifactId:result.artifacts[0].artifactId}).content,content);
  }
});
