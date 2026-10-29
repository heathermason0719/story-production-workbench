import {Core,newId} from '../src/core.mjs';
let input='';for await(const chunk of process.stdin)input+=chunk;const p=JSON.parse(input),core=new Core(p.root);
try{const result=core.controlledExecutionHost(p.policy).execute({projectId:p.projectId,commandId:newId(),type:'claimExecutionWork',expectedVersion:null,payload:{workId:p.workId,workerId:'independent-group-process',leaseMs:180000}});process.stdout.write(JSON.stringify({result}));}
catch(error){process.stdout.write(JSON.stringify({error:error.code??error.message}));process.exitCode=1;}
