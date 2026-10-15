import {Core} from '../src/core.mjs';
import {controlledCreator} from '../src/controlled-creator.mjs';
let input='';for await(const chunk of process.stdin)input+=chunk;
const p=JSON.parse(input);
try{const port=controlledCreator({...p.binding,core:new Core(p.root)}),result=await port.call(p.request);if(p.killAfterCommit)process.kill(process.pid,'SIGKILL');console.log(JSON.stringify({result}));}
catch(e){console.log(JSON.stringify({error:e.code??e.message}));process.exitCode=1;}
