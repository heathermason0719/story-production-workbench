import { loadReuseSource } from './media-reuse-source.mjs';
import { startWorkspace, readWorkspacePolicy } from './workspace.mjs';
import { DomainError } from './core.mjs';
import { createInterface } from 'node:readline';
try {
  const [root,policyFile,sourceFile,...extra]=process.argv.slice(2);
  if(!root||!policyFile||extra.length) throw new DomainError('USAGE');
  const host=await startWorkspace({root,policy:readWorkspacePolicy(policyFile),reuseSources:sourceFile?readWorkspacePolicy(sourceFile).sources.map(loadReuseSource):[]});
  for(const session of host.sessions)console.log('本机创作工作区 · 成员 '+session.actorId+'（仅将此地址交给该成员，以独立浏览器配置打开）：\n'+session.url);
  if(process.stdin.isTTY){
    console.log('会话到期：在此受信启动终端输入 r 成员序号，签发5分钟一次性重新进入链接；成员序号按以上列表从1开始。');
    const terminal=createInterface({input:process.stdin,output:process.stdout});
    terminal.on('line',line=>{
      const match=line.trim().match(/^r ([1-9][0-9]*)$/),member=match&&host.sessions[Number(match[1])-1];
      if(!member){console.log('请输入 r 成员序号');return;}
      try{const link=host.issueReentry(member.actorId);console.log('仅交给原成员；可粘贴到原看片页的重新进入栏：\n'+link.url);}catch(e){console.log(e instanceof DomainError?e.code:'REENTRY_FAILED');}
    });
  }
  for(const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{await host.close();process.exit(0);});
} catch(e) {console.error(e instanceof DomainError?e.code:'WORKSPACE_START_FAILED');process.exitCode=1;}
