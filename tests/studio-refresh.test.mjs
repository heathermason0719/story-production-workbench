import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorkPoll,watchSession,followCreation} from '../web/studio-state.js';

function fixture(){
  const page=new EventTarget(),win=new EventTarget(),timers=new Map();
  let serial=0,now=0;
  const clock={setTimeout(fn,ms){timers.set(++serial,{fn,ms});return serial;},clearTimeout(id){timers.delete(id);}};
  return {page,win,clock,timers,now:()=>now,advance:ms=>{now+=ms;},
    visibility(hidden){page.hidden=hidden;page.dispatchEvent(new Event('visibilitychange'));},
    due(){assert.equal(timers.size,1);const [id,{fn}]=[...timers][0];timers.delete(id);return fn();}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('no timer at rest, one check at a time, one immediate catch-up on return',async()=>{
  const env=fixture();let work=false,count=0,done;
  const poll=createWorkPoll({...env,delay:1800,needed:()=>work,read:async()=>{count++;await new Promise(ok=>done=ok);}});
  poll.sync();assert.equal(env.timers.size,0);
  work=true;poll.sync();poll.sync();assert.equal([...env.timers.values()][0].ms,1800);
  const first=env.due();await settle();poll.sync();assert.equal(env.timers.size,0);
  done();await first;assert.equal(env.timers.size,1);
  env.visibility(true);assert.equal(env.timers.size,0);
  env.visibility(false);assert.equal([...env.timers.values()][0].ms,0);
  const last=env.due();await settle();work=false;done();await last;
  assert.equal(count,2);assert.equal(env.timers.size,0);
  env.visibility(true);env.visibility(false);assert.equal(env.timers.size,0);
});

test('unmount during a slow read cannot reschedule or interfere with a new project',async()=>{
  const env=fixture();let done;
  const poll=createWorkPoll({...env,delay:2000,needed:()=>true,read:()=>new Promise(ok=>done=ok)});
  poll.sync();const old=env.due();await settle();poll.stop();poll.sync();
  const ticket=[...env.timers.keys()][0];assert.ok(ticket);
  done();await old;assert.deepEqual([...env.timers.keys()],[ticket]);
  poll.stop();env.visibility(true);env.visibility(false);assert.equal(env.timers.size,0);
});

test('slow or failed work reads do not turn into a tight retry loop',async()=>{
  const env=fixture();const poll=createWorkPoll({...env,delay:2000,needed:()=>true,read:async()=>{throw Error('offline');}});
  poll.sync();await env.due();assert.equal([...env.timers.values()][0].ms,4000);
  await env.due();assert.equal([...env.timers.values()][0].ms,8000);poll.stop();
});

test('a session stays quiet at rest, rechecks on return or renewed input and coalesces wake events',async()=>{
  const env=fixture();let reads=0,done;
  const stop=watchSession({...env,check:async()=>{reads++;await new Promise(ok=>done=ok);}});
  const press=()=>env.page.dispatchEvent(new Event('keydown'));
  press();env.advance(60000);assert.equal(reads,0);
  press();press();await settle();assert.equal(reads,1);
  env.advance(65000);press();assert.equal(reads,1);done();await settle();
  env.visibility(true);press();assert.equal(reads,1);
  env.visibility(false);env.win.dispatchEvent(new Event('focus'));await settle();assert.equal(reads,2);
  done();await settle();env.win.dispatchEvent(new Event('focus'));await settle();assert.equal(reads,2);
  stop();env.advance(60000);press();await settle();assert.equal(reads,2);
});

test('only actual work and a short wait for a late receipt keep the visible plan alive',()=>{
  const needs=followCreation();
  const sample=(phase,status,delivered=false)=>({delivery:{phase},executions:status?[{run:{workItems:[{attempts:[{attemptId:'one',runtime:{status,delivery:delivered?{late:true}:null}}]}]}}]:[]});
  for(const phase of ['complete','not_started','paused','blocked','needs_review'])assert(!needs([sample(phase)]));
  assert(needs([sample('running')]));
  assert(needs([sample('paused','cancel_requested')]));
  assert(!needs([sample('paused','cancel_requested',true)]));
  const stuck=sample('needs_confirmation','unknown');assert(needs([stuck]));
  for(let i=0;i<15;i++)needs([stuck]);
  assert(!needs([stuck]),'an old unresolved attempt cannot trigger permanent reads');
});
