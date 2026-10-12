import { Core } from '../src/core.mjs';
import { loadReuseSource } from '../src/media-reuse-source.mjs';
let raw='';for await(const b of process.stdin)raw+=b;try{const p=JSON.parse(raw),core=new Core(p.root),r=p.query?core.query(p.query):core.receiveReusedMedia(p.command,p.session,loadReuseSource(p.source));console.log(JSON.stringify(r));}catch(e){console.log(JSON.stringify({code:e.code??e.message}));process.exitCode=1;}
