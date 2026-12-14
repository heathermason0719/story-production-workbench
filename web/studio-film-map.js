import {readFilm} from './studio-film-session.js';
import {createFilmPages,filmTabs,stageSummary,filmIcon,element} from './studio-film-pages.js';

// Navigation here is about looking around. Only a deliberate "enter" crosses
// into the shell's guarded navigation and changes the working context.
export function createFilmMap({host,back,client,editor,production,getView,getPlace,actions,renderDocument,renderComparison,onStageChange=()=>{}}){
  let session=null,serial=0,previous=null;
  const current=s=>session===s&&s.view===getView();
  const fromWork=()=>Boolean(session?.returnable);
  function capture(){
    const node=document.activeElement,inside=document.getElementById('studio-columns')?.contains(node);
    const input=inside&&node.matches('textarea,input:not([type]),input[type=text],input[type=search]');
    const rich=inside&&node.closest('#studio-editor,.studio-editor-more');
    const selection=input?[node.selectionStart,node.selectionEnd,node.selectionDirection]:null;
    const scroll=input?[node.scrollTop,node.scrollLeft]:null;
    if(rich||!inside)editor.suspendForMap();
    return ()=>{
      if((rich||!inside)&&editor.returnFromMap())return;
      if(!node?.isConnected)return;
      node.focus({preventScroll:true});
      if(selection){node.setSelectionRange(...selection);node.scrollTop=scroll[0];node.scrollLeft=scroll[1];}
    };
  }
  function close({restore=false}={}){
    const old=session;if(!old)return;
    if(old.working&&old.page)previous={...old.scope,tab:old.tab,scroll:old.page.scrollTop};
    session=null;serial++;
    old.pages?.destroy();host.replaceChildren();host.hidden=true;
    back.hidden=true;delete document.body.dataset.filmMap;
    document.getElementById('studio-columns').hidden=false;
    document.querySelector('.studio-view-tools').hidden=false;
    onStageChange();
    if(restore)old.restore?.();
  }
  function dismiss(){
    if(!session||session.working)return;
    if(session.pages?.dismiss())return;
    if(fromWork())close({restore:true});
    else if(session.tab!=='home')session.show?.('home');
  }
  function pause(){
    if(!session)return;
    session.paused=true;session.returnFocus=document.activeElement;
    session.pages?.pause();host.hidden=true;back.hidden=true;
  }
  function resume(){
    if(!session?.paused)return false;
    session.paused=false;host.hidden=false;back.hidden=!fromWork();
    session.returnFocus?.focus({preventScroll:true});
    return true;
  }
  function open({tab,returnable=true,versions=false,restore}={}){
    const view=getView();
    if(!view||session?.working)return;
    const {projectId,routeId}=view.position;
    const sameFilm=previous&&projectId===previous.projectId&&routeId===previous.routeId;
    const here=!tab&&returnable&&sameFilm?previous:null;
    tab??=here?.tab??'home';
    if(session&&current(session)){
      if(session.show)session.show(tab,{versions});
      else session.select(tab);
      return;
    }
    close();
    const s=session={view,returnable,tab,restore:returnable?restore??capture():null,working:false};
    const token=++serial,active=()=>current(s)&&token===serial;
    const place=getPlace(view.position);
    document.getElementById('studio-columns').hidden=true;
    document.querySelector('.studio-view-tools').hidden=true;
    document.body.dataset.filmMap='open';
    back.hidden=!returnable;back.onclick=()=>{if(!s.working)close({restore:true});};
    host.hidden=false;
    const nav=element('nav','film-index'),page=element('section','film-page');
    nav.setAttribute('aria-label','作品栏目');page.setAttribute('aria-label','作品内容');
    s.page=page;s.scope={projectId,routeId};host.replaceChildren(nav,page);
    const buttons=new Map();
    for(const [id,title] of filmTabs){
      const b=element('button'),lines=element('span'),status=element('small');
      b.type='button';b.dataset.filmTab=id;b.setAttribute('aria-controls','film-current-stage');
      b.setAttribute('aria-label',title);b.setAttribute('aria-current',id===tab?'page':'false');
      lines.append(element('span','film-tab-name',title),status);b.append(filmIcon(id),lines);
      b.onclick=()=>s.show?s.show(id):s.select(id);
      nav.append(b);buttons.set(id,{b,status});
    }
    function mark(tab){
      onStageChange();
      for(const [id,{b}] of buttons)b.setAttribute('aria-current',id===tab?'page':'false');
      buttons.get(tab)?.b.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    s.select=id=>{s.tab=id;mark(id);};
    nav.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();const list=[...buttons.keys()],offset=e.key==='ArrowUp'||e.key==='ArrowLeft'?-1:1;
      const next=e.key==='Home'?0:e.key==='End'?list.length-1:(list.indexOf(s.tab)+offset+list.length)%list.length;
      const entry=buttons.get(list[next]).b;entry.focus({preventScroll:true});entry.click();
    };
    buttons.get(tab)?.b.focus({preventScroll:true});mark(tab);
    const loading=element('p','film-loading','正在翻开《'+view.catalog.project.name+'》…');
    loading.setAttribute('role','status');page.append(loading);
    const report=error=>{
      if(!active())return;
      const text=error?.message??'';
      const message=/[\u3400-\u9fff]/u.test(text)?text:'暂时没能打开，当前修改还在。请再试一次。';
      actions.notice(message,true);
    };
    async function enter(action){
      if(!active()||s.working)return;
      s.working=true;host.setAttribute('aria-busy','true');
      try{return await action(active);}
      catch(error){report(error);}
      finally{if(active()){s.working=false;host.setAttribute('aria-busy','false');}}
    }
    async function read(){
      host.setAttribute('aria-busy','true');
      try{
        const material=place?.panel==='materials'?actions.lastMaterial(projectId,routeId):null;
        const primary=await readFilm({view,client,production,editor,place,material,active});
        if(!active())return;
        let showing,previewSerial=0;
        async function inspect(d){
          const ticket=++previewSerial;
          try{
            const next=d===primary.script?primary:await primary.inspectScript(d);
            if(!active()||ticket!==previewSerial||!next||s.working)return;
            install(next);s.show('script');
          }catch(e){if(ticket===previewSerial)report(e);}
        }
        function install(film){
          s.pages?.destroy();showing=film;
          const summary=stageSummary(film);
          for(const [id,{status}] of buttons)status.textContent=summary[id]??'';
          s.pages=createFilmPages({page,film,production,actions,active,enter,report,renderDocument,renderComparison,
            status:(id,label)=>{if(active()&&showing===film)buttons.get(id).status.textContent=label;},
            here:film===primary?here:null,inspect,show:id=>s.show(id),returnable,resume:()=>close({restore:true})});
        }
        install(primary);
        s.show=(id,options={})=>{
          if(!active()||s.working)return;
          previewSerial++;
          if(id==='home'&&showing!==primary)install(primary);
          s.select(id);s.pages.show(id,options);
        };
        s.show(s.tab,{versions:versions&&s.tab===tab});
      }catch(error){
        if(!active())return;
        const retry=element('button','film-light','重新打开');
        retry.onclick=()=>{retry.disabled=true;read();};
        page.replaceChildren(element('p','film-loading','刚才没有读到这部作品。'),retry);
        report(error);
      }finally{if(active())host.setAttribute('aria-busy','false');}
    }
    read();
  }
  function reload(){
    if(!session||session.working||session.paused)return;
    const {tab,returnable,restore}=session;
    close();open({tab,returnable,restore});
  }
  return {open,close,pause,resume,dismiss,reload,captureWork:capture,
    updateTitle:()=>session?.pages?.updateTitle(),get tab(){return session?.tab;},
    get manuscriptId(){return session?.pages?.manuscriptId;},
    get isOpen(){return Boolean(session);},get busy(){return Boolean(session?.working);}};
}
