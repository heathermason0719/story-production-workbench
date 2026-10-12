import { Core } from '../src/core.mjs';
import { runMockStep } from '../src/mock-executor.mjs';
import { syntheticExecutionControl } from './execution-fixture.mjs';
let input='';for await(const chunk of process.stdin)input+=chunk;
const p=JSON.parse(input),core=new Core(p.root),host=core.executionHost(syntheticExecutionControl);
try {
  let result;
  if(p.mode==='step')result=runMockStep({core,host,...p});
  else if(p.mode==='query')result=core.query(p.query);
  else result=host.execute(p.command,p.leaseKey);
  console.log(JSON.stringify({result}));
  if(p.hold)setInterval(()=>{},1000);
}catch(e){console.log(JSON.stringify({error:e.code??e.message,details:e.details}));process.exitCode=1;}
