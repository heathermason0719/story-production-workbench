import { Core } from '../src/core.mjs';
let input='';for await(const b of process.stdin)input+=b;const p=JSON.parse(input);
try{console.log(JSON.stringify(new Core(p.root).receiveLocalImage(p.command,p.session,Buffer.from(p.base64,'base64'))));}catch(e){console.log(JSON.stringify({code:e.code??e.message}));process.exitCode=1;}
