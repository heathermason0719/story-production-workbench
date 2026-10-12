// Offline audit: copy only explicitly listed source files to a new /private/tmp tree.
// No application startup, dependencies, network, subprocesses, credentials, or real project data.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const SOURCE = process.argv[2] || '/Users/xiaobaimac/Developer/workbench-source-lab/screenwriter_workbench_v1.8.8';
const root = fs.mkdtempSync('/private/tmp/writer-audit-');
const copy = path.join(root, 'source'); fs.mkdirSync(copy);
const files = ['safe-path', 'version-store', 'project-api', 'module-engine', 'prompt-loader', 'workflow-engine', 'segment-engine', 'segment-state-api', 'outline-pipeline', 'review-engine'];
const hashes = {};
for (const name of files) {
  const b = fs.readFileSync(path.join(SOURCE, 'server', name + '.js'));
  fs.writeFileSync(path.join(copy, name + '.js'), b);
  hashes['server/' + name + '.js'] = crypto.createHash('sha256').update(b).digest('hex');
}
console.log(JSON.stringify({ node: process.version, tmp: root, source_hashes: hashes }));
const stubs = {
  './logger': { log() {} },
  './review-engine': { runReview: async () => ({ all_approved: true, verdicts: [] }), persistReviewResult: async () => {} },
  './sub-agent-runner': { loadAgent: async () => ({ id: 'fake', name: 'fake' }) },
  './ws-hub': { broadcast() {} },
};
const cache = {};
function load(name) {
  if (cache[name]) return cache[name].exports;
  const mod = { exports: {} }; cache[name] = mod;
  const req = (id) => {
    if (Object.hasOwn(stubs, id)) return stubs[id];
    if (['fs', 'path', 'crypto'].includes(id)) return require(id);
    if (id.startsWith('./') && files.includes(id.slice(2))) return load(id.slice(2));
    throw new Error('AUDIT_BLOCKED_DEPENDENCY: ' + id);
  };
  vm.runInNewContext('(function(require,module,exports,__dirname){\n' + fs.readFileSync(path.join(copy,name+'.js'),'utf8') + '\n})', {
    console, process: { pid: process.pid }, setTimeout, clearTimeout,
  }, { filename: name + '.js' })(req, mod, mod.exports, copy);
  return mod.exports;
}
const report = (id, status, detail) => console.log(JSON.stringify({ id, status, detail }));
async function project(name) {
  const dir = path.join(root, 'data/projects', name);
  await fsp.mkdir(path.join(dir,'.workbench/workflows'), { recursive:true });
  await fsp.writeFile(path.join(dir,'.workbench/project.json'),JSON.stringify({ name, type:'原创', core_constraints:{total_episodes:2} }));
  return dir;
}
async function waitUntil(fn) {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise(r=>setTimeout(r,5)); }
  throw new Error('fixture timeout');
}
(async()=>{
  const vs = load('version-store');
  const p = await project('baseline');
  const versions = await Promise.all(Array.from({ length:20 },()=>vs.allocateVersion(p,'原创','剧本','作者')));
  assert.equal(new Set(versions).size,20);
  await vs.writeVersion(p,'原创','剧本','v1','A'.repeat(1000));
  await assert.rejects(vs.writeVersion(p,'原创','剧本','v1','tiny'),e=>e.code==='SUSPICIOUS_SHRINK');
  await vs.setCurrent(p,'原创','剧本','v20');
  await vs.deleteVersion(p,'原创','剧本','v20');
  assert.equal((await vs.getModuleState(p,'原创','剧本')).current,'v19');
  await assert.rejects(vs.writeVersion(p,'原创','剧本','v20','resurrect'),e=>e.code==='VERSION_GONE');
  const reused=await vs.allocateVersion(p,'原创','剧本','作者'); assert.equal(reused,'v20');
  report('C1','PASS',{ allocation_concurrency:20, shrink_guard:true, delete_current_fallback:true, gone_guard:true, deleted_number_reused:reused });

  const ambiguous=await project('Story-v1-demo');
  const first=await vs.allocateVersion(ambiguous,'原创','剧本','作者');
  const second=await vs.allocateVersion(ambiguous,'原创','剧本','作者');
  const secondPath=path.join(ambiguous,'原创/剧本',vs.computeFilename('Story-v1-demo','剧本',second,'作者'));
  await fsp.writeFile(secondPath,'IMPORTANT DRAFT');
  const third=await vs.allocateVersion(ambiguous,'原创','剧本','作者');
  assert.equal(second,third); assert.equal(await fsp.readFile(secondPath,'utf8'),'');
  report('F1','REPRODUCED',{ first,second,third, visible_versions:(await vs.getModuleState(ambiguous,'原创','剧本')).versions, previous_draft_overwritten_empty:true });

  const duplicate=await project('duplicate');
  await vs.allocateVersion(duplicate,'原创','剧本','作者');
  await fsp.writeFile(path.join(duplicate,'原创/剧本/v1.md'),'legacy same version');
  assert.equal(await vs.deleteVersion(duplicate,'原创','剧本','v1'),true);
  assert.equal((await vs.getModuleState(duplicate,'原创','剧本')).versions.includes('v1'),true);
  report('F2','REPRODUCED',{ delete_returned:true, same_version_remains:true });

  let callbacks=[];
  stubs['./channels']={runByChannel:async opts=>{ callbacks.push(opts); return 'mock_'+callbacks.length; }};
  const wf=load('workflow-engine');
  const routes={}; const app={};
  for (const method of ['get','post','delete']) app[method]=(route,fn)=>{ routes[method+' '+route]=fn; };
  wf.register(app,{},root);
  const victim=await project('traversal');
  let response;
  await routes['post /api/workflows']({body:{project_name:'traversal',workflow:{name:'../project',steps:[],scope:'原创'}}},{status(){return this;},json(x){response=x;}});
  const overwritten=JSON.parse(await fsp.readFile(path.join(victim,'.workbench/project.json'),'utf8'));
  assert.equal(overwritten.name,'../project');
  report('F3','REPRODUCED',{workflow_name:'../project',overwritten:'.workbench/project.json',returned_success:!!response.workflow});

  const empty=await project('empty-workflow');
  await fsp.writeFile(path.join(empty,'.workbench/workflows/empty.json'),JSON.stringify({name:'empty',scope:'原创',steps:[{module:'创意',agent_id:'fake'}]}));
  let workflowFinished;
  const wr=await wf.runWorkflow({config:{},workbenchRoot:root,project_name:'empty-workflow',workflow_name:'empty',onEvent:e=>{if(e.event==='finished')workflowFinished=e;}});
  await waitUntil(()=>callbacks.length===1);
  const channelCall=callbacks.shift();
  assert.equal(fs.existsSync(path.join(empty,'.workbench/workflow-runs',wr.run_id+'.json')),false);
  channelCall.on_complete({success:true,exit_code:0,full_text:'Let us discuss first.'});
  await waitUntil(()=>workflowFinished);
  const current=await vs.readCurrent(empty,'原创','创意');
  assert.equal(current.content,''); assert.equal(workflowFinished.data.status,'success');
  report('F4','REPRODUCED',{workflow_status:workflowFinished.data.status,current_version:current.version,current_bytes:current.content.length,active_run_checkpoint:false});

  const cancel=await project('cancel-workflow');
  await fsp.writeFile(path.join(cancel,'.workbench/workflows/cancel.json'),JSON.stringify({name:'cancel',scope:'原创',steps:[{module:'创意',agent_id:'fake'}]}));
  let cancelFinished;
  const cr=await wf.runWorkflow({config:{},workbenchRoot:root,project_name:'cancel-workflow',workflow_name:'cancel',onEvent:e=>{if(e.event==='finished')cancelFinished=e;}});
  await waitUntil(()=>callbacks.length===1);
  assert.equal(wf.cancelWorkflow(cr.run_id),true);
  callbacks.shift().on_complete({success:true,exit_code:0});
  await waitUntil(()=>cancelFinished);
  const cancelledState=await vs.getModuleState(cancel,'原创','创意');
  assert.equal(cancelFinished.data.status,'cancelled'); assert.equal(cancelledState.current,'v1');
  report('F5','REPRODUCED',{workflow_status:'cancelled',current_still_promoted:cancelledState.current,meaning:'cancel is deferred flag; running step still commits'});

  const seg=load('segment-engine');
  const complete=await project('segment-complete');
  const opts={config:{},workbenchRoot:root,wsHub:{broadcast(){}},project_name:'segment-complete',scope:'原创',moduleName:'剧本',agent_id:'fake',segment_size:2,total:2};
  const sr=await seg.startSegment(opts);
  const sc=callbacks.shift();
  await fsp.writeFile(path.join(complete,'.workbench/segment-tmp/原创/剧本',sr.version+'.tmp.md'),'## 第1集\nA\n## 第2集\nB');
  await sc.onEvent({event:'complete',run_id:'mock',data:{is_error:false}});
  const resumed=await seg.startSegment({...opts,version:sr.version});
  assert.equal(resumed.segment_start,1);
  report('F6','REPRODUCED',{finished_version:sr.version,resumed_segment_start:resumed.segment_start,meaning:'completed segment-state deleted; explicit continue API restarts at episode 1'});
  callbacks.shift();
  stubs['./channels'].runByChannelAndWait=async o=>({agent_id:o.agent_id,agent_name:o.agent_id,success:o.agent_id==='approve',full_text:o.agent_id==='approve'?'最终结论: ✅ 通过':''});
  const review=await load('review-engine').runReview({config:{},workbenchRoot:root,project_name:'segment-complete',members:['approve','failed'],target_content:'Draft',onEvent(){}});
  assert.equal(review.all_approved,true); assert.equal(review.incomplete,true); assert.equal(review.failed,1);
  report('F7','REPRODUCED',{members:2,failed:review.failed,incomplete:review.incomplete,all_approved:review.all_approved,meaning:'all_approve excludes failed reviewers; workflow only checks all_approved'});
  report('SUMMARY','PASS',{confirmed:7,controls:1,network_calls:0,subprocess_calls:0,source_write_calls:0});
})().catch(e=>{console.error(e);process.exitCode=1;});
