import {versionName} from './studio-presentation.js';

// Opening this local menu and reading or comparing a draft are strictly read-only.
// The shell owns the single explicit "continue" command, including conflict checks.
export function filmVersions({container,stage,film,item,element,button,actions,enter,active,renderDocument,renderComparison}){
  const current=item.revision;
  const named=!item.changed&&current?.nameVersion>0&&current.versionName;
  const trigger=button((named||'正在写')+'  ⌄',toggle,'film-version-switch');
  trigger.dataset.filmVersions='';trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-label',(named||'正在写')+'，看看以前的稿子');
  const box=element('div','film-versions'),pop=element('section','film-version-list');
  pop.hidden=true;box.append(trigger,pop);container.append(box);
  let pending=0,preview=null,offset=0;
  const controller=new AbortController();
  document.addEventListener('pointerdown',e=>{if(!box.contains(e.target)&&!pop.hidden)hide();},{signal:controller.signal});
  function hide(){
    pending++;pop.hidden=true;trigger.setAttribute('aria-expanded','false');
  }
  function dismiss(){
    if(preview){
      pending++;preview.remove();preview=null;stage.hidden=false;
      trigger.focus({preventScroll:true});return true;
    }
    if(!pop.hidden){hide();trigger.focus({preventScroll:true});return true;}
    return false;
  }
  async function toggle(){
    if(!pop.hidden){dismiss();return;}
    trigger.setAttribute('aria-expanded','true');pop.hidden=false;
    await list(offset);
  }
  async function list(start){
    const token=++pending;
    pop.replaceChildren(element('small','','正在找以前的稿子…'));
    try{
      const history=await film.history(item.document,start);
      if(token!==pending||!active())return;
      offset=start;
      const top=element('header','film-row');
      top.append(element('strong','','以前的稿子'),button('历史版本',()=>{hide();actions.history(item.document);},'film-link'));
      pop.replaceChildren(top);
      if(!history.total)pop.append(element('p','film-note','还没有旧稿，正在写的内容会自动保存。'));
      for(const r of history.revisions){
        const head=r.revisionId===current?.revisionId;
        const row=button('',()=>show(r),'film-version-row');
        row.dataset.filmVersion=r.revisionId;
        row.title=versionName(r);
        const label=element('span','',versionName(r));
        if(r.nameVersion>0&&r.versionNumber)label.append(element('small','film-version-index','第 '+r.versionNumber+' 稿'));
        row.append(label,element('small','',head?(item.changed?'这次修改前':'当前稿'):r.revisionId===item.document.state?.selection?'已正式采用':'看看'));
        pop.append(row);
      }
      if(history.total>history.revisions.length){
        const nav=element('footer','film-row');
        if(offset)nav.append(button('较新的稿子',()=>list(Math.max(0,offset-12)),'film-link'));
        if(start+history.revisions.length<history.total)nav.append(button('更早的稿子',()=>list(start+12),'film-link'));
        pop.append(nav);
      }
    }catch{
      if(token===pending&&active())pop.replaceChildren(button('暂时没读到，再试一次',()=>list(start),'film-link'));
    }
  }
  async function show(revision){
    hide();
    const token=++pending;
    stage.hidden=true;
    preview=element('section','film-stage film-readback');
    preview.dataset.filmPreview=revision.revisionId;stage.after(preview);
    const header=element('header','film-row'),back=button('‹  正在写的稿子',dismiss,'film-light');
    header.append(back,element('span','film-note','翻看旧稿不会影响正在写的内容'));
    const content=element('div','film-readback-body');
    preview.append(header,content);back.focus({preventScroll:true});
    content.append(element('p','film-note','正在翻开…'));
    try{
      const r=await film.revision(item.document,revision.revisionId);
      if(!active()||token!==pending)return;
      if(r.revisionId!==revision.revisionId||r.objectId!==item.objectId)throw Error('版本已变化');
      const text=r.content.text;
      function draw(compare){
        const bar=element('div','film-row film-action-row');
        const same=current?.revisionId===r.revisionId&&!item.changed;
        const title=element('h1','film-subtitle',versionName(r));bar.append(title);
        if(!same)bar.append(button(compare?'只看这稿':'并排比较',()=>draw(!compare),'film-light'));
        if(!same&&film.permissions.includes('edit')){
          const use=button('从这稿另写',()=>enter(active=>actions.use(film,item,r,active)),'film-primary');
          use.dataset.filmUse='';bar.append(use);
        }
        content.replaceChildren(bar);
        const sheets=element('div',compare?'film-compare':'film-single');
        for(const [label,body,other]of compare?[[versionName(r),text,item.text],['正在写',item.text,text]]:[['',text,null]]){
          const sheet=element('section','film-sheet');
          if(label)sheet.append(element('h2','film-caption',label));
          const article=element('article','film-prose');
          if(compare)renderComparison(article,body,other);else renderDocument(article,body);
          sheet.append(article);sheets.append(sheet);
        }
        content.append(sheets);
        if(!same&&film.permissions.includes('edit'))content.append(element('p','film-note',item.changed&&item.text.trim()?'换稿时会为正在写的内容留一稿。已经排好的分镜不会改变。':'原稿和已经排好的分镜都会保留。'));
      }
      draw(false);
    }catch{if(active()&&token===pending)content.replaceChildren(element('p','film-note','暂时没能打开这份稿。正在写的内容还在。'));}
  }
  return {toggle,dismiss,get preview(){return Boolean(preview);},destroy(){pending++;controller.abort();}};
}
