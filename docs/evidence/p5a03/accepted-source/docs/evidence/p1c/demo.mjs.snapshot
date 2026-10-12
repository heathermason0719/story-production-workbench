import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { organizationFixture } from '../../../tests/organization-fixture.mjs';
import { startWorkspace, readWorkspacePolicy } from '../../../src/workspace.mjs';
const directory=mkdtempSync(join(tmpdir(),'workbench-p1b-demo-'));
const f=await organizationFixture(directory),host=await startWorkspace({root:f.root,policy:readWorkspacePolicy(f.policyFile)});
console.log(`合成短片与连载工作区。停止服务后数据仍保留于 ${directory}\n数据根：${f.root}\n私有配置：${f.policyFile}\n本次本机会话地址：${host.url}`);
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await host.close();process.exit(0);});
