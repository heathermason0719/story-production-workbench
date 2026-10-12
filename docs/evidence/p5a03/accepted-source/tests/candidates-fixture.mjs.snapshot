import { contextFixture, material } from './context-fixture.mjs';
import { newId } from '../src/core.mjs';
import { canonical, hash } from '../src/contracts.mjs';

export async function candidateFixture(t, count=0) {
  const s=await contextFixture(t,count);
  const p=structuredClone(s.request);
  // Use the exact current candidate as the writing baseline, not the selection.
  p.materials[0]=material(s,s.candidate,'exploration');
  const receipt=s.core.execute(s.command('createContextSnapshot',p));
  const snapshot=s.query('contextSnapshot',{snapshotId:receipt.snapshotId});
  const binding={projectId:s.projectId,branchId:s.branch,documentId:s.candidate.objectId,
    snapshotId:receipt.snapshotId,inputHash:receipt.inputHash,expectedHead:s.candidate.revisionId,
    toolId:'synthetic-writer',allowedTools:['readContext','submitCandidate','candidateResult']};
  const basis={schema:'synthetic-control/v1',synthetic:true,fixtureId:'p2b-control-fixture',revision:'1',
    scope:structuredClone(binding),historicalDelegationHash:hash(canonical(p.delegation))};
  const sources=p.materials.map(m=>m.reference);
  const submission=(text='合成 Agent 候选：人物甲找到来信。')=>({tool:'submitCandidate',arguments:{requestId:newId(),output:{schema:'text/v1',text},sources:structuredClone(sources)}});
  return {...s,snapshot,binding,basis,sources,submission};
}
