import { readWorkspacePolicy } from './workspace-policy.mjs';
import { openCreatorTools } from './creator-tools.mjs';
import { createInterface } from 'node:readline';
// A private, owner-only launcher configuration fixes the project/target/snapshot.
// JSON lines are data. No SQL, shell, filesystem path or author may be supplied.
try{if(process.argv.length!==3)throw Error('USAGE');const config=readWorkspacePolicy(process.argv[2]),host=openCreatorTools(config),lines=createInterface({input:process.stdin});for await(const line of lines){try{const result=await host.call(JSON.parse(line));console.log(JSON.stringify({ok:true,result}));}catch(e){console.log(JSON.stringify({ok:false,error:{code:e.code??'INVALID_TOOL_JSON',details:e.details??null}}));}}}catch(e){console.error(e.code??e.message);process.exitCode=1;}
