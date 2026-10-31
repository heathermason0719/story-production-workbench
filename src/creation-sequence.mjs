// Product-owned organization for bounded continuity work. These are references
// to original documents and Runs, not a second body or execution queue.
export function organizeContinuity({p,scopes,basisTarget,create,episodeName}){
 const targets=[basisTarget],selected=[{targetId:'basis',...p.basis}];
 const add=(id,role,episodeId,label,dependsOn,operation,context=[],output=false,existing=null)=>{const objectId=existing?.objectId??create(id,label,['outline','script','draft'].includes(role)?(role==='draft'?'script':role):'reference',episodeId);targets.push({id,objectId,branchId:existing?.branchId??basisTarget.branchId,episodeId,role,dependsOn:[...new Set(dependsOn)],output,instruction:p.instruction+'\n本项：'+label+'。只用准确依据，人物知情、时间、物件和未解线索分别保留，推断和歧义明确标记。',...(operation?{operation:{schema:'creation-text/v1',...operation}}:{}),...(context.length?{context}:{})});if(existing)selected.push({targetId:id,...existing});return id;};
 add('basis-summary','summary',null,'本次依据 · 有来源摘要',['basis'],{kind:'summary',sourceId:'basis'});
 let previous=null;
 for(const [i,episodeId]of scopes.entries()){
  const n=String(i+1),label=episodeName(episodeId),outline=n+'-outline',draft=n+'-draft',check=n+'-check',script=n+'-script',recheck=n+'-recheck',summary=n+'-summary',continuity=n+'-continuity',prior=previous?[previous.script,previous.summary,previous.continuity]:[],summaryPolicy=[{targetId:'basis',kind:'summary',summaryId:'basis-summary'},...(previous?[{targetId:previous.script,kind:'summary',summaryId:previous.summary}]:[])];
  add(outline,'outline',episodeId,label+' · '+(episodeId?'分集大纲':'大纲'),['basis','basis-summary',...prior],null,summaryPolicy,false,p.existing.find(x=>x.episodeId===episodeId&&x.role==='outline'));
  add(draft,'draft',episodeId,label+' · 剧本初稿',[outline,'basis','basis-summary',...prior],null,[{targetId:'basis',kind:'excerpt',maxCodePoints:400},...(previous?[{targetId:previous.script,kind:'summary',summaryId:previous.summary}]:[])],false,p.existing.find(x=>x.episodeId===episodeId&&x.role==='script'));
  add(check,'check',episodeId,label+' · 连续性检查',[draft,'basis','basis-summary',...(previous?[previous.continuity]:[])],{kind:'check',sourceId:draft},[{targetId:'basis',kind:'summary',summaryId:'basis-summary'}]);
  add(script,'script',episodeId,label+' · 剧本',[draft,check,outline,'basis-summary',...(previous?[previous.continuity]:[])],{kind:'repair',sourceId:draft,checkId:check},[],true);targets.at(-1).completionChecks=[recheck];
  add(recheck,'recheck',episodeId,label+' · 局部返修复查',[script,check,'basis','basis-summary',...(previous?[previous.continuity]:[])],{kind:'recheck',sourceId:script,checkId:check},[{targetId:'basis',kind:'summary',summaryId:'basis-summary'}]);
  add(summary,'summary',episodeId,label+' · 相邻集摘要',[script,recheck],{kind:'summary',sourceId:script});
  add(continuity,'continuity',episodeId,label+' · 人物时间与伏笔',[script,recheck,...(previous?[previous.continuity]:[])],{kind:'continuity',sourceId:script});
  previous={script,summary,continuity};
 }
 return {targets,selected};
}
