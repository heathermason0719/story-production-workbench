import { Core } from '../src/core.mjs';
import { writeFileSync, existsSync } from 'node:fs';
let input='';for await(const chunk of process.stdin)input+=chunk;const p=JSON.parse(input),core=new Core(p.root);
try {
  let result;
  if(p.mode==='control')result=core.controlHost(p.permissions).execute(p.command,p.session);
  else {
    const host=core.controlledExecutionHost(p.policy);
    if(p.mode==='submit')result=host.submit(p.command,p.leaseKey,()=>{
      if(p.marker)writeFileSync(p.marker,'synthetic executor launched');
      if(p.release){const deadline=Date.now()+5000;while(!existsSync(p.release)){if(Date.now()>deadline)throw Error('barrier timeout');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5);}}
      if(p.killAfterLaunch)process.kill(process.pid,'SIGKILL');
      return {processId:process.pid};
    });else result=host.execute(p.command,p.leaseKey);
  }
  if(p.killAfterCommit)process.kill(process.pid,'SIGKILL');
  // Worker lease is delivered only through this private synthetic test pipe.
  console.log(JSON.stringify({result}));
}catch(e){console.log(JSON.stringify({error:e.code??e.message}));process.exitCode=1;}
