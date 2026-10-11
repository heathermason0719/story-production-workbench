import { Core } from '../src/core.mjs';
let input='';for await(const b of process.stdin)input+=b;const p=JSON.parse(input);try{const core=new Core(p.root);console.log(JSON.stringify(p.query?core.query(p.query):core.executeHumanRevision(p.command,p.session)));}catch(e){console.log(JSON.stringify({code:e.code??e.message}));process.exitCode=1;}
