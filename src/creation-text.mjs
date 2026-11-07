import {validateProductionOperation,realizeProductionModel,productionModelContract} from './production-model.mjs';
import {canonical,hash,keys,fail,name} from './contracts.mjs';
const exact=(x,fields)=>keys(x,fields,fields,'INVALID_CREATION_TEXT');
const text=(x,max=16384)=>{if(typeof x!=='string'||!x.trim()||Buffer.byteLength(x)>max)fail('INVALID_CREATION_TEXT');};
export function validateCreationOperation(o){
 if(['production-conversion/v1','production-conversion/v2'].includes(o?.schema))return validateProductionOperation(o);
 if(o?.schema==='story-rewrite/v1'){
  keys(o,['schema','kind','sourceId','range'],['schema','kind','sourceId','range'],'INVALID_CREATION_OPERATION');if(o.kind!=='rewrite')fail('INVALID_CREATION_OPERATION');name(o.sourceId,'INVALID_CREATION_OPERATION');
  const r=o.range;keys(r,['start','length','quote'],['start','length','quote'],'INVALID_CREATION_OPERATION');
  if(!Number.isSafeInteger(r.start)||r.start<0||!Number.isSafeInteger(r.length)||r.length<1||!Number.isSafeInteger(r.start+r.length)||typeof r.quote!=='string'||Array.from(r.quote).length!==r.length)fail('INVALID_CREATION_OPERATION');return;
 }
 const kinds=['summary','continuity','check','repair','recheck'];if(!kinds.includes(o?.kind)||o.schema!=='creation-text/v1')fail('INVALID_CREATION_OPERATION');exact(o,['schema','kind','sourceId',...(['repair','recheck'].includes(o.kind)?['checkId']:[])]);name(o.sourceId);if(o.checkId)name(o.checkId);
}
export function creationSpan(snapshot,s){
 exact(s,['objectId','revisionId','start','length','quote']);if(!Number.isSafeInteger(s.start)||s.start<0||!Number.isSafeInteger(s.length)||s.length<1||s.length>8192)fail('CREATION_SPAN_MISMATCH');text(s.quote,32768);
 for(const m of snapshot.materials.filter(m=>m.status==='included')){const source=m.representation.type==='summary'?m.summarySource:m.source;if(source?.documentId!==s.objectId||source.revisionId!==s.revisionId)continue;const offset=m.representation.type==='excerpt'?m.representation.start:0,points=Array.from(m.text);if(s.start>=offset&&s.start+s.length<=offset+points.length&&points.slice(s.start-offset,s.start-offset+s.length).join('')===s.quote)return source;}
 fail('CREATION_SPAN_MISMATCH');
}
const evidence=(snapshot,x)=>{if(!Array.isArray(x)||!x.length||x.length>30)fail('CREATION_EVIDENCE_REQUIRED');return x.map(s=>({span:s,source:creationSpan(snapshot,s)}));};
const citations=xs=>xs.map(({span,source})=>'> '+span.quote.replaceAll('\n','\n> ')+'\n\n来源：'+source.documentName+' · 第'+(span.start+1)+'字起').join('\n\n');
function realizeStoryRewrite(operation,raw,snapshot,environment){
 exact(raw,['schema','text']);if(raw.schema!=='text/v1')fail('INVALID_CREATION_TEXT');text(raw.text,512*1024);let result;try{result=JSON.parse(raw.text);}catch{fail('INVALID_CREATION_TEXT');}
 exact(result,['schema','replacement']);if(result.schema!=='story-rewrite-result/v1'||typeof result.replacement!=='string'||Buffer.byteLength(result.replacement)>512*1024)fail('INVALID_CREATION_TEXT');
 const source=environment.source(operation.sourceId);if(!source)fail('CREATION_BINDING_NOT_AUTHORIZED');
 const m=snapshot.materials.find(m=>m.status==='included'&&m.source?.documentId===source.objectId&&m.source.revisionId===source.revisionId&&m.representation.type==='full');if(!m)fail('CREATION_REWRITE_FULL_SOURCE_REQUIRED');
 if(typeof m.text!=='string'||m.source.contentHash!==source.contentHash||hash(canonical({schema:'text/v1',text:m.text}))!==source.contentHash)fail('CREATION_REWRITE_SOURCE_MISMATCH');
 const points=Array.from(m.text),r=operation.range;if(r.start>points.length-r.length||points.slice(r.start,r.start+r.length).join('')!==r.quote)fail('CREATION_SPAN_MISMATCH');
 // Coordinates are frozen Unicode code points, so duplicate wording never
 // selects another occurrence and all surrounding whitespace stays untouched.
 const rendered=points.slice(0,r.start).join('')+result.replacement+points.slice(r.start+r.length).join('');text(rendered,512*1024);
 return {output:{schema:'text/v1',text:rendered},result};
}
export function realizeCreationText(operation,raw,snapshot,environment){
 validateCreationOperation(operation);if(['production-conversion/v1','production-conversion/v2'].includes(operation.schema))return realizeProductionModel(operation,raw,snapshot,environment);if(operation.schema==='story-rewrite/v1')return realizeStoryRewrite(operation,raw,snapshot,environment);let result;try{result=JSON.parse(raw.text);}catch{fail('INVALID_CREATION_TEXT');}const kind=operation.kind,source=environment.source(operation.sourceId);if(!source)fail('CREATION_BINDING_NOT_AUTHORIZED');let rendered;
 if(kind==='summary'){
  exact(result,['schema','text','evidence']);if(result.schema!=='creation-summary/v1')fail('INVALID_CREATION_TEXT');text(result.text);const refs=evidence(snapshot,result.evidence);if(!refs.some(x=>x.span.objectId===source.objectId&&x.span.revisionId===source.revisionId))fail('SUMMARY_SOURCE_MISMATCH');rendered='# 相邻成果摘要\n\n'+result.text+'\n\n## 准确原文依据\n\n'+citations(refs);
 }else if(kind==='continuity'){
  exact(result,['schema','facts']);if(result.schema!=='creation-continuity/v1'||!Array.isArray(result.facts)||!result.facts.length||result.facts.length>100)fail('INVALID_CREATION_TEXT');rendered='# 人物、时间与未决线索\n\n这些是本次有来源的创作资料，推断和未定内容不作为既定事实。\n';
  const categories={knowledge:'人物知情',state:'人物状态',time:'时间先后',clue:'未解伏笔',object:'物件去向'},certainty={stated:'原文明确',inferred:'推断',unresolved:'未定'};
  for(const f of result.facts){exact(f,['category','subjectKey','subject','statement','certainty','evidence']);if(!categories[f.category]||!certainty[f.certainty])fail('INVALID_CREATION_TEXT');name(f.subjectKey);text(f.subject,200);text(f.statement,4000);const refs=evidence(snapshot,f.evidence);rendered+='\n## '+f.subject+' · '+categories[f.category]+'\n\n【'+certainty[f.certainty]+'】'+f.statement+'\n\n'+citations(refs)+'\n';}
 }else if(kind==='check'||kind==='recheck'){
  exact(result,['schema','findings']);if(result.schema!=='creation-check/v1'||!Array.isArray(result.findings)||result.findings.length>30)fail('INVALID_CREATION_TEXT');rendered='# '+(kind==='recheck'?'局部返修复查':'连续性与范围检查')+'\n\n机器检查建议，未替代创作者审阅或正式采用。\n';
  for(const [i,f]of result.findings.entries()){exact(f,['source','kind','description','blocking','evidence']);name(f.kind);text(f.description);if(typeof f.blocking!=='boolean'||f.source.objectId!==source.objectId||f.source.revisionId!==source.revisionId)fail('CREATION_CHECK_SCOPE');const src=creationSpan(snapshot,f.source),refs=evidence(snapshot,f.evidence);rendered+='\n## '+(i+1)+' · '+f.kind+' · '+(f.blocking?'需处理':'保留提醒')+'\n\n'+f.description+'\n\n'+citations([{span:f.source,source:src},...refs])+'\n';}if(!result.findings.length)rendered+='\n本次检查未再指出问题；这不等于真人认可或对叙事正确性的保证。\n';
 }else{
  exact(result,['schema','patches']);if(result.schema!=='creation-repair/v1'||!Array.isArray(result.patches))fail('INVALID_CREATION_TEXT');const report=environment.result(operation.checkId);if(report?.schema!=='creation-check/v1')fail('CREATION_REPAIR_CHECK_REQUIRED');const selected=report.findings.filter(f=>f.blocking&&f.source.objectId===source.objectId&&f.source.revisionId===source.revisionId).map(f=>f.source).sort((a,b)=>a.start-b.start);
  const m=snapshot.materials.find(m=>m.status==='included'&&m.source.documentId===source.objectId&&m.source.revisionId===source.revisionId&&m.representation.type==='full');if(!m)fail('CREATION_REPAIR_FULL_SOURCE_REQUIRED');const points=Array.from(m.text);let end=0;if(selected.length!==result.patches.length)fail('CREATION_PATCH_SCOPE');for(const [i,p]of result.patches.entries()){exact(p,['objectId','revisionId','start','length','quote','replacement']);if(typeof p.replacement!=='string'||Buffer.byteLength(p.replacement)>32768)fail('INVALID_CREATION_TEXT');const {replacement,...span}=p;if(canonical(span)!==canonical(selected[i])||p.start<end)fail('CREATION_PATCH_SCOPE');creationSpan(snapshot,span);end=p.start+p.length;}
  for(const p of [...result.patches].reverse())points.splice(p.start,p.length,...Array.from(p.replacement));rendered=points.join('');if(!rendered.trim())fail('INVALID_CREATION_TEXT');
 }
 const output={schema:'text/v1',text:kind==='repair'?rendered:rendered+'\n'};return {output,result};
}
function operationEnvironment(snapshot,version,bindings,candidates){
 const target=version.targets.find(t=>t.id===snapshot.request.creation.targetId);if(!target?.operation)return null;const selected=snapshot.request.creation.bindingIds.map(id=>bindings.find(b=>b.bindingId===id)).filter(Boolean);return {operation:target.operation,source:id=>selected.find(b=>b.targetId===id),result:id=>{const b=selected.find(b=>b.targetId===id),c=b&&candidates.find(c=>c.revisionId===b.revisionId&&c.status==='accepted');return c?.creationResult;}};
}
export function creationCandidateOutput(db,snapshot,raw){
 if(snapshot.request.schema!=='context-request/v3')return null;const row=db.prepare('SELECT payload FROM creation_plan_versions WHERE id=?').get(snapshot.request.creation.planVersionId);if(!row)fail('CREATION_PLAN_NOT_FOUND');const version=JSON.parse(row.payload),bindings=db.prepare('SELECT id,payload FROM creation_plan_bindings WHERE id IN ('+snapshot.request.creation.bindingIds.map(()=>'?').join(',')+')').all(...snapshot.request.creation.bindingIds).map(b=>({bindingId:b.id,...JSON.parse(b.payload)})),candidates=db.prepare('SELECT payload FROM agent_candidates').all().map(c=>JSON.parse(c.payload)),env=operationEnvironment(snapshot,version,bindings,candidates);return env?realizeCreationText(env.operation,raw,snapshot,env):null;
}
export function validateCreationCandidateOutput(rows,snapshot,candidate){
 const v=(rows.creation_plan_versions??[]).find(v=>v.id===snapshot.request.creation?.planVersionId),version=v&&JSON.parse(v.payload),bindings=(rows.creation_plan_bindings??[]).map(b=>({bindingId:b.id,...JSON.parse(b.payload)})),candidates=(rows.agent_candidates??[]).map(c=>JSON.parse(c.payload)),env=version&&operationEnvironment(snapshot,version,bindings,candidates);if(!env||candidate.schema!=='agent-candidate/v2')fail('CREATION_CANDIDATE_RELATION_MISMATCH');const r=realizeCreationText(env.operation,candidate.output,snapshot,env);if(canonical(r.output)!==canonical(candidate.revisionOutput)||canonical(r.result)!==canonical(candidate.creationResult)||hash(canonical(r.output))!==candidate.revisionOutputHash)fail('CREATION_CANDIDATE_RELATION_MISMATCH');
}
export function creationTextContract(operation,source,report){
 if(!operation)return null;if(['production-conversion/v1','production-conversion/v2'].includes(operation.schema))return productionModelContract(operation);
 if(operation.schema==='story-rewrite/v1'){
  validateCreationOperation(operation);return {instruction:'本项只改写 operation.range 指定的准确原文范围，source 是冻结的原稿绑定。start 从0开始，start/length按Unicode码点，quote必须与该位置逐字相等；重复文字也只使用所给位置，不搜索或猜测其他位置。只返回严格JSON，放在text/v1.text中，结构为 {"schema":"story-rewrite-result/v1","replacement":"仅此范围的新文字"}，不得添加其他字段或返回全文。replacement保留需要的换行与空白，不裁剪或规范化。工作台会保全原始返回，用准确原稿前缀、replacement、原稿后缀组成完整文稿，范围外文字逐字保留。',source,operation};
 }
 const span='{objectId,revisionId,start,length,quote}；start/length按Unicode码点，quote必须逐字相等',schemas={summary:'{"schema":"creation-summary/v1","text":"摘要正文","evidence":[准确引文]}',continuity:'{"schema":"creation-continuity/v1","facts":[{"category":"knowledge|state|time|clue|object","subjectKey":"本次区分身份的名称","subject":"人物或物件名称","statement":"陈述","certainty":"stated|inferred|unresolved","evidence":[准确引文]}]}',check:'{"schema":"creation-check/v1","findings":[{"source":准确引文,"kind":"问题种类","description":"说明","blocking":true,"evidence":[准确引文]}]}',repair:'{"schema":"creation-repair/v1","patches":[{"objectId":"准确稿件","revisionId":"准确版本","start":0,"length":1,"quote":"原文","replacement":"仅此范围的新文字"}]}'};return {instruction:'本项返回严格JSON，放在text/v1.text中；工作台会保全原始返回，并将可读文稿另由确定规则实现。'+(schemas[operation.kind==='recheck'?'check':operation.kind])+'\n准确引文为'+span+'。只引当前实际输入中的文字，不引用未载入原文。'+(operation.kind==='repair'?'补丁必须按start排序，恰好覆盖本次检查全部blocking范围，不改变范围外文字；没有blocking问题时返回空patches。':'事实、推断及未定分别表达，不合并仅同名人物，不以评分代替问题。'),source,operation,...(operation.kind==='repair'?{repairRanges:report?.findings.filter(f=>f.blocking).map(f=>f.source)??[]}:{} )};
}
export function validateMachineCreationIssue(p,{version,snapshot,candidate,bindings,issues,candidates}){
 const bad=()=>fail('CREATION_CANDIDATE_MISMATCH'),context=snapshot?.request.creation,check=version.targets.find(t=>t.id===context?.targetId),op=check?.operation;if(candidate?.status!=='accepted'||candidate.creationResult?.schema!=='creation-check/v1'||!op||!['check','recheck'].includes(op.kind)||op.sourceId!==p.targetId||context.planVersionId!==p.planVersionId)bad();
 const source=bindings.find(b=>context.bindingIds.includes(b.bindingId)&&b.targetId===op.sourceId);if(!source||source.revisionId!==p.revisionId)bad();const report=candidate.creationResult;
 if(p.recheckOf===null){const expected={source:{objectId:source.objectId,revisionId:p.revisionId,start:p.start,length:p.length,quote:p.quote},kind:p.kind,description:p.description,blocking:p.blocking,evidence:p.evidence};if(!report.findings.some(f=>canonical(f)===canonical(expected)))bad();return;}
 if(op.kind!=='recheck')bad();const old=issues.find(i=>i.issueId===p.recheckOf),checkBinding=bindings.find(b=>context.bindingIds.includes(b.bindingId)&&b.targetId===op.checkId),original=candidates.find(c=>c.revisionId===checkBinding?.revisionId);if(!old||old.candidateId!==original?.candidateId||p.kind!==old.kind||p.blocking!==report.findings.some(f=>f.blocking)||canonical(p.evidence)!==canonical([{objectId:version.targets.find(t=>t.id===old.targetId)?.objectId,revisionId:old.revisionId,start:old.start,length:old.length,quote:old.quote}]))bad();const m=snapshot.materials.find(m=>m.source.documentId===source.objectId&&m.source.revisionId===source.revisionId&&m.representation.type==='full');if(!m||p.start!==0||p.length!==1||p.quote!==Array.from(m.text)[0])bad();
}
