// Synthetic host process for real SQLite concurrency; never an Agent-facing CLI.
import { Core } from '../src/core.mjs';
let input='';for await(const chunk of process.stdin)input+=chunk;
try {
  const {root,binding,basis,request}=JSON.parse(input);
  const result=new Core(root).agentTools(binding,()=>basis).call(request);
  console.log(JSON.stringify({ok:true,result}));
}catch(e){console.log(JSON.stringify({ok:false,error:{code:e.code,message:e.message,details:e.details}}));process.exitCode=1;}
