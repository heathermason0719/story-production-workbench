import { setup } from './p0b-support.mjs';
import { request, material } from './context-fixture.mjs';
import { delegationFor } from '../src/control.mjs';

// Only the idea is authored by the engineering member. The target has no text.
export function writingFixture(t, executor={id:'codex-cli',version:'0.160.1',model:'gpt-6-astra'}, options={}) {
  const s=setup(t,options.stagingRoot), session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const intent=s.core.execute(s.command('createDocument',{name:'故事想法',purpose:'intent',episodeId:null})).objectId;
  const documentId=s.core.execute(s.command('createDocument',{name:'首份大纲',purpose:'outline',episodeId:null})).objectId;
  const idea=s.core.executeHumanRevision(s.command('createRevision',{objectId:intent,branchId:s.branch,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:'一个即将拆迁的海边修钟铺里，年轻送信员发现每只停摆的钟都留着一段没有说出口的告别。写一个温暖但不煽情的短片故事。'},inputs:[]}),session);
  const host=s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract','override','authorize','revoke']}]);
  const current=()=>s.query('projectControl');
  const control=(type,payload)=>host.execute(s.command(type,payload,{expectedVersion:current().version}),session);
  const rule={responsibility:'writing',branchId:s.branch,documentIds:[documentId],materials:[{documentId:intent,revisionId:idea.revisionId,descendants:false}],actions:['readContext','candidateResult','submitCandidate','execute','derive'],maxIterations:3};
  if(options.actions)rule.actions=options.actions;
  const contract=control('setCreationContract',{text:'工程成员明确委派：仅依据已保存故事想法，为空白大纲写首稿；不批准或采用。',rules:[rule],restoredFrom:null});
  const effective=()=>s.query('effectiveControl',{branchId:s.branch,documentId,responsibility:'writing'});
  const authorization=control('authorizeProduction',{text:'合成材料写作接缝授权；真实模型另需当前用户范围许可。',scope:{branchId:s.branch,documentIds:[documentId],responsibility:'writing'},controlHashes:[{documentId,controlHash:effective().controlHash}],executor,materials:rule.materials,expiresAt:Date.now()+3600000,limits:{maxCalls:3,maxConcurrent:1,maxInputBytes:262144,maxOutputBytes:65536,maxAmount:null},derivation:'within-scope'});
  const snapshot=s.core.execute(s.command('createContextSnapshot',request(s,[material(s,idea,'exploration')],{delegation:delegationFor(effective()),prompt:{id:'first-writing',version:'1',text:'根据故事想法创作一份约400字的中文短片大纲，有具体人物、冲突和结局。请实际使用工具读取上下文并提交原创首稿。'},tools:{id:'workbench-creator',version:'1',text:'read_context, submit_candidate, candidate_result, status'}})));
  const binding={projectId:s.projectId,branchId:s.branch,documentId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:null,toolId:'codex-writer',allowedTools:['readContext','candidateResult','submitCandidate']};
  const policy={authorizationId:authorization.id,responsibility:'writing',executor};
  return {...s,session,intent,idea,documentId,contract,authorization,rule,policy,binding,control,effective,current};
}
