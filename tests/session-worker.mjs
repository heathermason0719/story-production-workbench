import { Core } from '../src/core.mjs';
let input='';for await(const b of process.stdin)input+=b;
const p=JSON.parse(input),core=new Core(p.root,{members:p.members,confirm:()=>{}});
try{const session=core.reenterReviewSession(p.projectId,p.actorId),result=core.executeHumanRevision(p.command,session);console.log(JSON.stringify({ok:true,result,member:core.inspectReviewSession(p.projectId,session).actorId}));}catch(e){console.log(JSON.stringify({ok:false,code:e.code??e.message}));process.exitCode=1;}
