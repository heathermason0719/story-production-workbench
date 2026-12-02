import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {workspaceAgent} from '../src/workspace-agent.mjs';
import {workspaceAV} from '../src/workspace-av.mjs';
import {workspaceAudio} from '../src/workspace-audio.mjs';
import {workspaceImages} from '../src/workspace-images.mjs';
import {workspaceVideos} from '../src/workspace-videos.mjs';

test('workspace workers check pending work once on startup, then make no idle database queries', async t => {
  let runsQueries = 0;
  const project = {projectId:'fixture', access:[{actions:['executeAgent']}]};
  const core = {
    root:mkdtempSync(join(tmpdir(),'workspace-idle-')),
    query({type}) {
      if(type==='executionRuns') runsQueries++;
      return type==='executionRuns' ? [] : {authorizations:[]};
    },
  };
  const workers = [workspaceAgent,workspaceAV,workspaceAudio,workspaceImages,workspaceVideos].map(start=>start(core,[project]));
  t.after(async()=>{await Promise.all(workers.map(worker=>worker.close()));rmSync(core.root,{recursive:true,force:true});});
  await delay(200);
  assert.equal(runsQueries,5,'each worker checks existing work once');
  await delay(370);
  assert.equal(runsQueries,5,'no task changes means no more reads');
});

test('only relevant committed activity wakes the affected project; close unsubscribes', async () => {
  const {watchWorkspaceQueue,wakeWorkspaceQueue}=await import('../src/workspace-queue.mjs');
  const root='/synthetic-queue-signal-test';
  const batches=[];
  const stop=watchWorkspaceQueue({root},[{projectId:'A'},{projectId:'B'}],changed=>batches.push([...changed]));
  const turn=()=>new Promise(resolve=>setImmediate(resolve));
  try {
    await turn();
    assert.deepEqual(batches,[['A','B']]);
    wakeWorkspaceQueue(root,'A','saveDraft');
    wakeWorkspaceQueue(root+'-other','A','createExecutionRun');
    await turn();
    assert.deepEqual(batches,[['A','B']]);
    wakeWorkspaceQueue(root,'B','createExecutionRun');
    wakeWorkspaceQueue(root,'B','advanceExecutionRun');
    await turn();
    assert.deepEqual(batches,[['A','B'],['B']]);
  } finally {await stop();}
  wakeWorkspaceQueue(root,'A','createExecutionRun');
  await turn();
  assert.deepEqual(batches,[['A','B'],['B']]);
});
