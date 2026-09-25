import { startWorkspace, readWorkspacePolicy } from './workspace.mjs';
import { DomainError } from './core.mjs';
try {
  const [root,policyFile,...extra]=process.argv.slice(2);
  if(!root||!policyFile||extra.length) throw new DomainError('USAGE');
  const host=await startWorkspace({root,policy:readWorkspacePolicy(policyFile)});
  for(const session of host.sessions)console.log('本机创作工作区 · 成员 '+session.actorId+'（仅将此地址交给该成员，以独立浏览器配置打开）：\n'+session.url);
  for(const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{await host.close();process.exit(0);});
} catch(e) {console.error(e instanceof DomainError?e.code:'WORKSPACE_START_FAILED');process.exitCode=1;}
