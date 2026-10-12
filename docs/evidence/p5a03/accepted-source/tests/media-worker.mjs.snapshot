import { Core } from '../src/core.mjs';
import { runImageStep,reconcileImage } from '../src/image-runner.mjs';
import { fakeImageProvider } from '../src/fake-image-provider.mjs';
import { join } from 'node:path';
let input='';for await(const chunk of process.stdin)input+=chunk;
const p=JSON.parse(input),core=new Core(p.root),adapter=fakeImageProvider(join(p.root,'fake-ledger.sqlite'),{delayMs:80,onSubmit:()=>{if(p.crash)process.kill(process.pid,'SIGKILL');}});
try{let result;if(p.mode==='reconcile')result=await reconcileImage({...p,core,adapter});else result=await runImageStep({...p,core,executor:adapter,workerId:'worker-'+process.pid});console.log(JSON.stringify({ok:true,result}));}catch(e){console.log(JSON.stringify({ok:false,code:e.code??e.message}));process.exitCode=1;}
