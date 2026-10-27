import {Core} from '../src/core.mjs';
let text='';for await(const b of process.stdin)text+=b;
const p=JSON.parse(text),core=new Core(p.root);
try{const result=p.command?core.executeHumanRevision(p.command,p.session):core.query(p.query);console.log(JSON.stringify({result}));}catch(e){console.log(JSON.stringify({error:e.code??e.message}));process.exitCode=1;}
