import { Core } from '../src/core.mjs';
let input='';for await(const b of process.stdin)input+=b;
const p=JSON.parse(input),core=new Core(p.root);
try{const result=core.controlledExecutionHost(p.policy).observeMedia(p.command,Buffer.from(p.bytes,'base64'));console.log(JSON.stringify({ok:true,result}));}catch(e){console.log(JSON.stringify({ok:false,code:e.code??'FAILED'}));process.exitCode=1;}
