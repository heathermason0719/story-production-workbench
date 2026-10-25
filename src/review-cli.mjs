import { readFileSync, lstatSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Core, DomainError } from './core.mjs';
import { keys, id,canonical,hash } from './contracts.mjs';
import { token } from './review.mjs';

// Operator-only terminal host. Never expose this entrypoint as a Codex/MCP tool.
// Policy is trusted configuration, not command data. OS account access is the trust boundary.
try {
  const [root, policyFile, actorId, requestFile, ...extra]=process.argv.slice(2);
  if(!root||!policyFile||!actorId||!requestFile||extra.length) throw new DomainError('USAGE');
  if(!process.stdin.isTTY||!process.stdout.isTTY||typeof process.getuid!=='function') throw new DomainError('LOCAL_TERMINAL_REQUIRED');
  const stat=lstatSync(policyFile);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(stat.mode & 0o077)) throw new DomainError('UNTRUSTED_MEMBER_POLICY');
  const policy=JSON.parse(readFileSync(policyFile,'utf8'));
  keys(policy,['projectId','members'],['projectId','members'],'INVALID_REVIEW_HOST'); id(policy.projectId);
  const command=JSON.parse(readFileSync(requestFile,'utf8'));
  if(command.projectId!==policy.projectId) throw new DomainError('PROJECT_MISMATCH');
  const confirm=async(view,challenge)=>{
    // JSON escapes control characters in all proposal text; no terminal control injection.
    process.stdout.write(JSON.stringify(view,null,2)+'\n');
    const terminal=createInterface({input:process.stdin,output:process.stdout});
    try { return await terminal.question(`确认以上成员、动作、修订、输入及预期采用状态；输入 ${challenge} 批准，其他输入取消：`); }
    finally { terminal.close(); }
  };
  const core=new Core(root,{members:policy.members,confirm});
  const session=core.openReviewSession(command.projectId,actorId);
  const reviewer=core.humanReviewHost({projectId:command.projectId,branchId:command.payload.branchId,actorId,actions:['approveRevision','rejectRevision','adoptRevision','setLock']});
  const view=reviewer.prepare(command,session),viewHash=hash(canonical(view)),challenge=token().slice(0,12);
  if(await confirm(view,challenge)!==challenge)throw new DomainError('REVIEW_DECLINED');
  const result=reviewer.execute(command,session,viewHash);
  process.stdout.write(JSON.stringify({ok:true,result})+'\n');
} catch(error) {
  process.stdout.write(JSON.stringify({ok:false,error:{code:error instanceof DomainError ? error.code:'REVIEW_HOST_ERROR',...(error instanceof DomainError?{details:error.details}:{})}})+'\n');
  process.exitCode=1;
}
