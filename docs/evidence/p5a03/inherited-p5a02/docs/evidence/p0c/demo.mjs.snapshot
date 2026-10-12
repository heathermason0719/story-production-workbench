import { Core,newId } from '../../../src/core.mjs';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const root=mkdtempSync(join(tmpdir(),'p0c-demo-'));
try {
  const core=new Core(root),projectId=newId(),namespace=newId();
  const execute=(type,payload)=>core.execute({projectId,commandId:newId(),type,expectedVersion:null,payload});
  const query=(type,args={})=>core.query({projectId,type,...args});
  execute('createProject',{name:'P0c 合成-v1-导入'});
  const {branchId}=execute('createBranch',{name:'导入候选',fromBranchId:null,expectedSourceVersion:null});
  const content=readFileSync(new URL('../bridge/synthetic-export.json',import.meta.url),'utf8');
  const source={namespace,sourceProject:"bridge-synthetic",sourceSnapshot:"two-episodes-v1",format:'legacy-json-v1',files:[{sourceKey:'bridge',path:'synthetic-export.json',content}]};
  const plan=query('dryRunImport',{branchId,source});
  const before={objects:query('objects').length,events:query('events').length};
  const receipt=execute('importLegacy',{branchId,source,expectedPlanHash:plan.planHash});
  const replayPlan=query('dryRunImport',{branchId,source});
  const replay=execute('importLegacy',{branchId,source,expectedPlanHash:replayPlan.planHash});
  const invalid=structuredClone(source),bad=JSON.parse(content);
  bad.episodes[0].scenes[0].shots[0].duration=-3;
  bad.episodes[0].scenes[0].shots[0].lines[1].speaker='未注册人物';
  invalid.files[0].content=JSON.stringify(bad);
  const rejected=query('dryRunImport',{branchId,source:invalid});
  console.log(JSON.stringify({before,plan,receipt,replayPlan,replayReceiptId:replay.receiptId,
    sameReceipt:receipt.receiptId===replay.receiptId,objectsAfter:query('objects').length,
    originalBytesEqual:query('sourceArtifact',{artifactId:receipt.artifacts[0].artifactId}).content===content,
    selected:receipt.mappings.map(m=>query('branchObject',{branchId,objectId:m.objectId}).selection),rejected},null,2));
} finally {rmSync(root,{recursive:true,force:true});}
