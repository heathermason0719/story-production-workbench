import {locationURL,shortId} from './navigation-state.js';
import {markSource} from './source-range.js';
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const medium={image:'图片',video:'视频',audio:'声音'},kinds={dialogue:'对白',narration:'旁白',music:'音乐',effect:'音效',ambience:'环境声'};
const roles={character:'人物',location:'地点',appearance:'造型',voice:'声音身份'};
const issueText={EDIT_STALE_INPUTS:'来源采用已变化或未采用',EDIT_MATERIAL_NOT_CURRENT:'已有其他采用版本',EDIT_MATERIAL_UNADOPTED:'尚未采用',MISSING_CONTENT:'原素材字节缺失',CORRUPT_CONTENT:'原素材字节损坏',MEDIA_RECORD_UNREADABLE:'素材记录无法核对'};

export function createAVBrowser({navigation,onError,onEdit,canSelect}){
  const root=document.getElementById('av-browser');let state,shotId,cueId;
  const exactURL=(path,target={})=>locationURL({path,projectId:navigation.context.projectId,episode:navigation.context.episode,objectId:null,revisionId:null,...target});
  const origin=()=>exactURL('/av',{objectId:state.objectId,revisionId:state.revisionId,shotId,cueId});
  const link=(label,path,target={})=>{const a=node('a',label,'av-link');a.href=exactURL(path,{returnTo:origin(),...target});return a;};
  function remember(){navigation.setTarget({objectId:state.objectId,revisionId:state.revisionId,shotId:shotId??null,cueId:cueId??null});}
  function choose(kind,id){if(!canSelect())return;if(kind==='shot'){shotId=id;cueId=null;}else cueId=id;remember();render();}
  function button(label,fn){const b=node('button',label);b.onclick=()=>{try{fn();}catch(e){onError(e);}};return b;}
  function sourcePanel(source,title){
    document.getElementById('av-source-title').textContent=title;
    document.getElementById('av-source-meta').textContent=`${source.name} · 来源版本 ${shortId(source.revisionId)} · 原文第 ${source.start+1}—${source.end} 字${source.currentSelection===source.revisionId?' · 当前采用':source.currentSelection?' · 当前采用已变化，仍显示原来源':' · 来源尚未采用'}`;
    const mark=markSource(document.getElementById('av-source-text'),source.fullText,source.start,source.end);
    const links=document.getElementById('av-source-links');links.replaceChildren(link('在故事中继续查看此原文','/',{objectId:source.documentId,revisionId:source.revisionId,sourceStart:source.start,sourceEnd:source.end,episode:source.currentParentId??'project'}));
    document.getElementById('av-source').showModal();mark.scrollIntoView({block:'center'});
  }
  document.getElementById('av-source-close').onclick=()=>document.getElementById('av-source').close();
  function references(refs){
    const list=node('div',null,'av-references');
    if(!refs.length)list.append(node('p','这个目标没有登记人物、地点、造型或声音身份引用。'));
    for(const ref of refs){
      const r=state.references.find(x=>x.objectId===ref.objectId&&x.revisionId===ref.revisionId),item=node('article');
      item.dataset.referenceId=ref.objectId;item.dataset.revisionId=ref.revisionId;
      item.append(node('strong',`${roles[ref.role]??'引用'} · ${r?.name??'无法核对引用'} · ${shortId(ref.objectId)}`),node('p',`来源版本 ${shortId(ref.revisionId)} · ${r?.adopted?'当前采用':r?.currentSelection?'需要核对：正式采用已变化':'尚未正式采用'}`));
      if(r){const detail=node('details'),summary=node('summary','查看这版设定');detail.append(summary,node('pre',r.text),link('打开此准确身份版本','/av',{episode:'project',objectId:r.objectId,revisionId:r.revisionId}));item.append(detail);}
      list.append(item);
    }
    return list;
  }
  function materialList(requirements){
    const list=node('div',null,'av-materials');
    if(!requirements.length)list.append(node('p','这个目标没有登记素材需求；可在方案修订中明确需要的素材。'));
    for(const r of requirements){
      const item=node('article');item.dataset.requirementId=r.requirementId;
      const current=r.materials.filter(m=>m.exactPlan),flags=[];
      if(current.some(m=>m.adopted))flags.push('已采用');if(current.some(m=>m.review==='pending'))flags.push('待审');
      if(r.missing)flags.push('缺失');if(current.some(m=>!m.readable||m.issues.some(i=>!['EDIT_MATERIAL_UNADOPTED','EDIT_MATERIAL_NOT_CURRENT'].includes(i.code))))flags.push('需要核对');
      item.append(node('strong',`${medium[r.medium]} · ${r.description}`),node('p',flags.join(' · ')||'已有素材'));
      if(r.missing)item.append(node('p','此准确方案版本尚无可读素材。旧版本素材会单独标明。','av-warning'));
      for(const m of r.materials){
        const row=node('div',null,'av-material-row');row.dataset.materialRevisionId=m.revisionId;
        const decision=m.adopted?'已采用':{pending:'待审',approved:'已批准 · 未采用',rejected:'已拒用'}[m.review];
        row.append(node('p',`${m.source} · ${decision} · 版本 ${shortId(m.revisionId)}${m.exactPlan?'':' · 旧方案版本 '+shortId(m.planRevisionId)+'，未用于所看版本'}`));
        if(m.issues.length)row.append(node('p',m.issues.map(i=>issueText[i.code]??`需要核对（${i.code}）`).join('；'),m.issues.some(i=>i.code==='EDIT_STALE_INPUTS'||!m.readable)?'av-warning':''));
        row.append(link(m.readable?'预览 / 人审 / 局部返修':'打开准确记录核对',m.path,{objectId:m.objectId,revisionId:m.revisionId}));item.append(row);
      }
      if(!current.length){
        const target=r.targets[0];
        if(target)item.append(link('查看已建立的素材目标',target.path,{objectId:target.objectId,revisionId:target.initialRevisionId}));
        else if(state.selection===state.revisionId)item.append(link('为这个需求选择素材入口', {image:'/images',video:'/videos',audio:'/audio'}[r.medium],{planId:state.objectId,planRevisionId:state.revisionId,requirementId:r.requirementId}));
        else item.append(node('p','新接收或生产须先核对并正式采用此准确方案；现有素材仍可查看。'));
      }
      if(r.references.length)item.append(references(r.references));list.append(item);
      item.append(link('汇总比较与审阅此需求的候选','/materials',{planId:state.objectId,planRevisionId:state.revisionId,requirementId:r.requirementId}));
    }
    return list;
  }
  function cueCard(c){
    const item=node('article',null,'av-cue');item.dataset.cueId=c.cueId;
    const positions=c.shotIds.map(id=>state.proposal.shots.findIndex(s=>s.shotId===id)+1);
    item.append(button(`${kinds[c.kind]} · ${c.instruction}`,()=>choose('cue',c.cueId)),node('p',positions.length===0?'独立声音 · 未关联镜头':positions.length>1?'跨镜头 '+positions.map(n=>String(n).padStart(2,'0')).join('、'):'关联镜头 '+String(positions[0]).padStart(2,'0')));
    item.querySelector('button').setAttribute('aria-pressed',String(cueId===c.cueId));return item;
  }
  function render(){
    root.replaceChildren();if(!state){root.append(node('p','选择一份已保存方案，查看镜头与声音。'));return;}
    const bar=node('div',null,'av-reading-bar');bar.append(node('p',`正在查看版本 ${shortId(state.revisionId)} · ${state.selection===state.revisionId?'已正式采用':state.selection?'尚未采用，当前采用为 '+shortId(state.selection):'方案尚未正式采用'}`));
    bar.append(button('修订这个方案 / 人审',onEdit));root.append(bar);
    const grid=node('div',null,'av-browse-grid'),list=node('section',null,'av-shot-list'),detail=node('section',null,'av-shot-detail');list.append(node('h3','镜头列表'));
    state.proposal.shots.forEach((s,i)=>{
      const b=button(`${String(i+1).padStart(2,'0')} · ${s.description}`,()=>choose('shot',s.shotId));b.dataset.shotId=s.shotId;b.setAttribute('aria-pressed',String(shotId===s.shotId&&!cueId));
      const src=state.sources.find(x=>x.shotId===s.shotId);b.append(node('small',src?.text??'来源无法核对'));
      const req=state.requirements.filter(r=>r.targetType==='shot'&&r.targetId===s.shotId);b.append(node('small',req.map(r=>`${medium[r.medium]}：${r.missing?'缺失':r.materials.some(m=>m.exactPlan&&m.adopted)?'已采用':'待决定'}`).join(' · ')||'未登记画面素材需求'));list.append(b);
    });
    if(cueId){
      const c=state.proposal.cues.find(x=>x.cueId===cueId);detail.dataset.cueId=cueId;
      detail.append(node('p','独立声音详情','eyebrow'),node('h3',`${kinds[c.kind]} · ${c.instruction}`),cueCard(c));
      if(c.source){const src=state.sources.find(s=>s.shotId===c.source.shotId);detail.append(node('blockquote',c.source.text),button('定位准确台词原文',()=>sourcePanel({...src,...c.source},'声音的准确台词来源')));}
      else detail.append(node('p','创作声音意图；没有绑定剧本台词来源。'));
      detail.append(references(c.voice?[{role:'voice',...c.voice}]:[]),materialList(state.requirements.filter(r=>r.targetType==='cue'&&r.targetId===cueId)));
    }else{
      const s=state.proposal.shots.find(x=>x.shotId===shotId),src=state.sources.find(x=>x.shotId===shotId);detail.dataset.shotId=shotId;
      detail.append(node('p','所选镜头','eyebrow'),node('h3',s.description),node('h4','来自这段故事'),node('blockquote',src.text),node('p',`${src.name} · 来源版本 ${shortId(src.revisionId)} · 原文第 ${src.start+1}—${src.end} 字${src.currentSelection===src.revisionId?' · 当前采用':src.currentSelection?' · 需要核对：剧本采用已变化':' · 来源尚未采用'}`));
      detail.append(button('定位原文',()=>sourcePanel(src,'镜头的准确剧本来源')),node('h4','涉及的创作设定'),references(s.references),node('h4','画面与素材'),materialList(state.requirements.filter(r=>r.targetType==='shot'&&r.targetId===shotId)));
      detail.append(node('h4','与这个镜头有关的声音'));const cues=state.proposal.cues.filter(c=>c.shotIds.includes(shotId));if(!cues.length)detail.append(node('p','没有登记关联声音。'));for(const c of cues)detail.append(cueCard(c));
    }
    const next=node('div',null,'av-next');next.append(node('h4','继续这段创作'));for(const edit of state.edits)next.append(link(`${edit.name} · ${edit.adopted?'采用计划':'保存计划'} ${shortId(edit.revisionId)}`,'/edit',{objectId:edit.objectId,revisionId:edit.revisionId}));
    if(!state.edits.length)next.append(node('p','此准确方案版本还没有看片计划。'),link('为此方案版本进入看片准备','/edit',{planId:state.objectId,planRevisionId:state.revisionId}));detail.append(next);
    const sounds=node('section',null,'av-independent-sounds');sounds.append(node('h3','独立声音与跨镜头关系'),node('p','声音以这份准确方案中的独立需求保存；跨镜头声音在所有相关镜头中可回查。'));
    if(!state.proposal.cues.length)sounds.append(node('p','此方案版本尚无声音需求。'));for(const c of state.proposal.cues)sounds.append(cueCard(c));const sidebar=node('div',null,'av-browse-sidebar');sidebar.append(list,sounds);grid.append(sidebar,detail);root.append(grid);
    root.dataset.revisionId=state.revisionId;root.dataset.browseReady='true';
  }
  return {clear(){state=null;render();},update(value){state=value;const location=navigation.context;
    shotId=location.shotId??state.proposal.shots[0].shotId;cueId=location.cueId??null;
    if(!state.proposal.shots.some(s=>s.shotId===shotId)||cueId&&!state.proposal.cues.some(c=>c.cueId===cueId))throw Object.assign(Error('指定镜头或声音不属于这份准确方案版本，请核对原链接。'),{code:'NAV_AV_TARGET_MISMATCH'});
    remember();render();}};
}
