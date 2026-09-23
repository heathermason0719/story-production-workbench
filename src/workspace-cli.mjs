import { startWorkspace, readWorkspacePolicy } from './workspace.mjs';
import { DomainError } from './core.mjs';
try {
  const [root,policyFile,...extra]=process.argv.slice(2);
  if(!root||!policyFile||extra.length) throw new DomainError('USAGE');
  const host=await startWorkspace({root,policy:readWorkspacePolicy(policyFile)});
  console.log('本机创作工作区（仅将此会话地址交给当前成员）：\n'+host.url);
  for(const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{await host.close();process.exit(0);});
} catch(e) {console.error(e instanceof DomainError?e.code:'WORKSPACE_START_FAILED');process.exitCode=1;}
