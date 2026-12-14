import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioMap,groupStoryDocuments,storyHistoryPage,storyReferenceEdges,storyDocumentPanel} from '../web/studio-map.js';
import {createWritingClient} from '../web/writing-client.js';

test('a 60 episode map keeps common references with an episode and searches episode names without conflating same-name manuscripts',()=>{
  const episodes=Array.from({length:60},(_,i)=>({objectId:'episode-'+i,name:'第 '+(i+1)+' 集',position:i+1}));
  const docs=episodes.flatMap(e=>Array.from({length:5},(_,i)=>({objectId:e.objectId+'-document-'+i,name:'同名文稿',episodeId:e.objectId,purpose:i?'outline':'script'})));
  docs.push({objectId:'shared',name:'人物资料',episodeId:null,purpose:'setting'},{objectId:'process',name:'连续性检查',episodeId:'episode-29',purpose:'reference'},{objectId:'trashed',name:'同名文稿',episodeId:'episode-29',trashed:true});
  const grouped=groupStoryDocuments(docs,episodes,{episodeId:'episode-29',processIds:['process']});
  assert.deepEqual(grouped.groups.map(g=>g.id),['project','episode-29']);assert.equal(grouped.groups[1].documents.length,5);assert.deepEqual(grouped.process.map(d=>d.objectId),['process']);
  assert.equal(new Set(groupStoryDocuments(docs,episodes).groups.flatMap(g=>g.documents).map(d=>d.objectId)).size,302);
  const search=groupStoryDocuments(docs,episodes,{query:'第 30 集'});assert.deepEqual(search.groups.map(g=>g.id),['episode-29']);assert.equal(search.groups[0].documents.length,6);
  assert.deepEqual(groupStoryDocuments(docs,episodes,{episodeId:'project'}).groups[0].documents.map(d=>d.objectId),['shared']);
  assert.equal(docs.length,303);
});

test('page boundaries remain finite for an empty manuscript, a partial last page, and stale offsets',()=>{
  assert.deepEqual(storyHistoryPage(0,60),{offset:0,limit:30,previous:null,next:null,start:0,end:0,total:0});
  assert.deepEqual(storyHistoryPage(61,60),{offset:60,limit:30,previous:30,next:null,start:61,end:61,total:61});
  assert.deepEqual(storyHistoryPage(61,999),storyHistoryPage(61,60));
  assert.equal(storyHistoryPage(101,NaN,1000).limit,100);assert.equal(storyHistoryPage(61,30).next,60);
});

test('reference edges match exact revision choices and never invent chronological links',()=>{
  const a={objectId:'a',revisionId:'a-new',inputs:[]},b={objectId:'b',revisionId:'b1',inputs:[{objectId:'a',revisionId:'a-old'}]},c={objectId:'c',revisionId:'c1',inputs:[{objectId:'a',revisionId:'a-new'},{objectId:'a',revisionId:'a-new'},{objectId:'missing',revisionId:'gone'}]};
  assert.deepEqual(storyReferenceEdges([a,b,c]),[{from:'a',to:'c',revisionId:'a-new'}]);
  assert.deepEqual(storyReferenceEdges([a,{...b,inputs:[]}]),[]);
});

test('editor destinations keep episode outlines distinct from common outlines and scripts',()=>{
  assert.equal(storyDocumentPanel({purpose:'outline',episodeId:'e'}),'episodes');assert.equal(storyDocumentPanel({purpose:'outline',episodeId:null}),'outline');
  assert.equal(storyDocumentPanel({purpose:'reference'}),'creative');assert.equal(storyDocumentPanel({purpose:'setting'}),'outline');assert.equal(storyDocumentPanel({purpose:'script'}),'script');assert.equal(storyDocumentPanel({purpose:'unspecified'}),'overview');
});

// Small DOM boundary for real event handlers. Browser integration owns layout,
// native modal focus trapping, actual scroll geometry and dark/narrow views.
function mapDOM(t){
  let document;
  const matches=(n,selector)=>selector.split(',').some(s=>{s=s.trim();if(s.startsWith('#'))return n.id===s.slice(1);if(s.startsWith('.'))return n.classList.contains(s.slice(1));if(s.startsWith('[')){const [key,value]=s.slice(1,-1).split('=');return key in n.attributes&&(value===undefined||n.attributes[key]===value.replaceAll('"',''));}return n.tagName===s.toUpperCase();});
  class Element{
    constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attributes={};this.dataset={};this.style={};this.value='';this.disabled=false;this.checked=false;this.className='';this._text='';this.scrollTop=0;this.scrollLeft=0;this.clientWidth=1000;this.clientHeight=550;this.listeners={};this.classList={contains:n=>this.className.split(' ').includes(n),add:(...ns)=>{this.className=[...new Set([...this.className.split(' ').filter(Boolean),...ns])].join(' ');},remove:(...ns)=>{this.className=this.className.split(' ').filter(n=>!ns.includes(n)).join(' ');},toggle:(n,value)=>{if(value??!this.classList.contains(n))this.classList.add(n);else this.classList.remove(n);}};}
    get textContent(){return this._text+this.children.map(n=>typeof n==='object'?n.textContent:String(n)).join('');}
    set textContent(value){this._text=String(value);for(const n of this.children)n.parent=null;this.children=[];}
    get isConnected(){return this===document.body||Boolean(this.parent?.isConnected);}
    setAttribute(key,value){this.attributes[key]=String(value);if(key==='id')this.id=String(value);if(key==='class')this.className=String(value);if(key==='value')this.value=String(value);if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,x)=>x.toUpperCase())]=String(value);}
    append(...xs){for(const x of xs){this.children.push(x);if(typeof x==='object')x.parent=this;}}
    prepend(...xs){for(const x of xs)if(typeof x==='object')x.parent=this;this.children.unshift(...xs);}
    replaceChildren(...xs){for(const n of this.children)if(typeof n==='object')n.parent=null;this.children=[];this._text='';this.append(...xs);}
    querySelectorAll(selector){const results=[];for(const n of this.children)if(typeof n==='object'){if(matches(n,selector))results.push(n);results.push(...n.querySelectorAll(selector));}return results;}
    querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
    addEventListener(name,fn){this.listeners[name]=fn;}
    contains(node){return node===this||this.children.some(child=>typeof child==='object'&&child.contains(node));}
    closest(selector){return matches(this,selector)?this:this.parent?.closest(selector)??null;}
    focus(){document.activeElement=this;}
    select(){}
    showModal(){this.open=true;}
    close(){this.open=false;}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
    scrollIntoView(){this.located=true;}
    setPointerCapture(){}
  }
  const old=globalThis.document;document={createElement:tag=>new Element(tag),createElementNS:(_ns,tag)=>new Element(tag)};document.body=new Element('body');globalThis.document=document;t.after(()=>{globalThis.document=old;});
  const editor=new Element('textarea');editor.value='原编辑器尚未保存的文字';document.body.append(editor);editor.focus();
  return {document,editor,get:id=>document.body.querySelector('#'+id),buttons:()=>document.body.querySelectorAll('button'),button:text=>document.body.querySelectorAll('button').find(b=>b.textContent===text),submit:()=>document.body.querySelector('#studio-map-action-form').onsubmit({preventDefault(){}})};
}

function setup(t,{invoke:intercept,navigateResult=true}={}){
  const dom=mapDOM(t),calls=[],events=[],notices=[],positions=[],storage=new Map();let serial=0;
  const revisions=[{objectId:'script',revisionId:'s2',branchId:'direction',versionNumber:2,versionName:'第二稿',nameVersion:1,parentRevisionIds:['s1'],inputs:[{objectId:'setting',revisionId:'p1'}],author:{kind:'human'},content:{text:'第二稿准确全文\n🙂'}},{objectId:'script',revisionId:'s1',branchId:'direction',versionNumber:1,versionName:'第一稿',nameVersion:1,parentRevisionIds:[],inputs:[],author:{kind:'human'},content:{text:'第一稿完整原文'}},{objectId:'setting',revisionId:'p1',branchId:'direction',versionNumber:1,versionName:'人物原始版',nameVersion:1,parentRevisionIds:[],inputs:[],content:{text:'人物资料准确旧稿'}}];
  const documents=[{objectId:'setting',name:'人物',purpose:'setting',episodeId:null,version:1,routeVersion:1,branchId:'direction',revisionId:'p1',revision:{versionName:'人物原始版'},inputs:[],hasDraft:false,trashed:false},{objectId:'script',name:'雨夜剧本',purpose:'script',episodeId:null,version:3,routeVersion:4,branchId:'direction',revisionId:'s2',revision:{versionName:'第二稿'},inputs:[{objectId:'setting',revisionId:'p1'}],hasDraft:true,draftVersion:6,trashed:false}];
  const route={routeId:'route',name:'雨夜来信',version:7,token:'frozen-source-token',documents},second={...route,routeId:'other-route',name:'另一条故事',documents:documents.map(d=>({...d,branchId:null,hasDraft:false}))};
  let current={position:{projectId:'project',routeId:'route',objectId:'script',directionId:'direction',revisionId:null},catalog:{project:{name:'合成测试作品'},storyRoute:route,actions:['edit']},listing:{documents,episodes:[]},creationPlans:[]};
  const answer=async(method,input)=>{
    if(method==='listStoryRoutes')return {routes:[route,second].map(({documents,...r})=>r)};
    if(method==='readStoryRoute')return input.routeId==='route'?route:second;
    if(method==='readStoryHistory')return {objectId:input.objectId,routeId:input.routeId,revisions:revisions.filter(r=>r.objectId===input.objectId).slice(input.offset,input.offset+input.limit).map(({content,...r})=>r),directions:[{branchId:'direction',name:'原来的写法',head:'s2',hasDraft:true,draftVersion:6},{branchId:'earlier',name:'保留的早期写法',head:'s1',hasDraft:true,draftVersion:3}],total:revisions.filter(r=>r.objectId===input.objectId).length};
    if(method==='readStoryRevision')return revisions.find(r=>r.objectId===input.objectId&&r.revisionId===input.revisionId);
    if(method==='readStoryDocument')return {document:documents.find(d=>d.objectId===input.objectId),directions:[{branchId:input.directionId,name:input.directionId==='earlier'?'保留的早期写法':'原来的写法',head:'s1',draft:{text:'完整人工草稿\n保留第二行',version:3,inputs:[{objectId:'setting',revisionId:'p1'}],baseRevisionId:'s1'}}]};
    if(method==='selectStoryRevision')return {branchId:'new-direction',revisionId:input.revisionId};
    if(method==='resumeStoryDirection')return {branchId:input.branchId};
    if(method==='forkStoryRoute')return {routeId:'other-route',name:input.name};
    return {};
  };
  const client=createWritingClient({actorId:'member',uid:()=>String(++serial),storage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},invoke:async(method,input)=>{calls.push({method,input:structuredClone(input)});events.push(method);const result=await(intercept?intercept(method,input,answer):answer(method,input));return structuredClone(result);}});
  const map=createStudioMap({client,getView:()=>current,guard:async()=>{events.push('guard');},notify:(text,error)=>notices.push({text,error}),navigate:async p=>{events.push('navigate');positions.push(p);return navigateResult;},renderDocument:(node,text)=>{node.textContent=text;},renderComparison:(node,text)=>{node.textContent=text;}});t.after(()=>map.destroy());
  return {dom,map,calls,events,notices,positions,storage,client,route,revisions,setView:value=>{current=value;},get view(){return current;}};
}

test('opening, route browsing and closing only read metadata and keep the original editor alive',async t=>{
  const s=setup(t);await s.map.open();assert.equal(s.map.isOpen,true);assert.equal(s.dom.get('studio-story-map').tagName,'SECTION');assert.equal(s.dom.get('studio-story-map').open,undefined);
  assert.deepEqual(s.calls.map(c=>c.method),['listStoryRoutes','readStoryRoute']);assert.equal(s.events.includes('guard'),false);
  const select=s.dom.get('studio-map-route');select.value='other-route';await select.onchange();assert.equal(s.positions.length,0);assert.equal(s.events.includes('guard'),false);
  s.map.close();assert.equal(s.map.isOpen,false);assert.equal(s.dom.editor.isConnected,true);assert.equal(s.dom.editor.value,'原编辑器尚未保存的文字');assert.equal(s.dom.document.activeElement,s.dom.editor);
});

test('history uses a bounded page, exact reading fetches one body, and remembered map state contains no manuscript text',async t=>{
  const s=setup(t);await s.map.open({objectId:'script',level:'history'});
  assert.deepEqual(s.calls.at(-1),{method:'readStoryHistory',input:{projectId:'project',routeId:'route',objectId:'script',offset:0,limit:30}});
  await s.dom.button('第二稿').onclick();assert.equal(s.dom.get('studio-map-reader').textContent,'第二稿准确全文\n🙂');
  assert.deepEqual(s.calls.filter(c=>c.method==='readStoryRevision').map(c=>c.input.revisionId),['s2']);assert.equal(s.positions.length,0);
  s.map.close();const stored=[...s.storage.values()].join('');for(const r of s.revisions)assert.equal(stored.includes(r.content.text),false);
  await s.map.open();assert.equal(s.dom.get('studio-map-reader'),null);assert.equal(s.dom.get('studio-map-tab-overview').attributes['aria-current'],'page');assert.equal(s.positions.length,0);assert.equal(s.events.includes('guard'),false);
});

test('opening another manuscript from the map goes straight to its current draft without choosing a revision',async t=>{
  const s=setup(t);await s.map.open();
  const open=s.dom.buttons().find(b=>b.dataset.mapOpenDocument==='setting');
  assert.equal(open.textContent,'打开文稿');await open.onclick();
  assert.deepEqual(s.positions,[{projectId:'project',routeId:'route',episode:'project',objectId:'setting',directionId:null,revisionId:null,panel:'outline'}]);
  assert.ok(s.events.indexOf('guard')>=0&&s.events.indexOf('guard')<s.events.indexOf('navigate'));
  assert.deepEqual(s.calls.map(c=>c.method),['listStoryRoutes','readStoryRoute']);
});

test('an explicit manuscript being previewed takes precedence over the editor behind the map',async t=>{
  const s=setup(t);await s.map.open({level:'overview',objectId:'setting'});
  const featured=s.dom.buttons().find(b=>b.dataset.mapOpenDocument==='setting').parent.parent;
  assert.match(featured.className,/sm-focus-card/);
  await s.dom.get('studio-map-tab-history').onclick();
  assert.equal(s.calls.find(c=>c.method==='readStoryHistory').input.objectId,'setting');
  assert.equal(s.view.position.objectId,'script');assert.equal(s.positions.length,0);
});

test('history follows the manuscript being read, while browsing never changes the writing target',async t=>{
  const s=setup(t);await s.map.open();
  await s.dom.button('人物原始版').onclick();
  assert.equal(s.dom.get('studio-map-reader').attributes['data-object-id'],'setting');
  await s.dom.get('studio-map-tab-history').onclick();
  assert.equal(s.calls.find(c=>c.method==='readStoryHistory').input.objectId,'setting');
  assert.equal(s.positions.length,0);assert.equal(s.events.includes('guard'),false);
  assert.equal(s.view.position.objectId,'script');
});

test('continue is explicit, guarded, and carries only the chosen historical reference setting',async t=>{
  const s=setup(t);await s.map.open({objectId:'script',level:'history'});await s.dom.button('第二稿').onclick();await s.dom.get('studio-map-continue').onclick();
  assert.equal(s.dom.get('studio-map-carry-references').checked,true);assert.equal(s.calls.some(c=>c.method==='selectStoryRevision'),false);
  s.dom.get('studio-map-carry-references').checked=false;await s.dom.submit();
  const write=s.calls.find(c=>c.method==='selectStoryRevision');assert.deepEqual(write.input,{projectId:'project',commandId:'1',routeId:'route',objectId:'script',revisionId:'s2',expectedDocumentVersion:4,carryReferences:false});
  assert.ok(s.events.indexOf('guard')<s.events.indexOf('selectStoryRevision'));assert.equal(s.positions[0].routeId,'route');assert.equal(s.positions[0].directionId,'new-direction');assert.equal(s.positions[0].revisionId,'s2');assert.equal(s.positions[0].panel,'script');assert.equal(s.map.isOpen,false);
});

test('an uncertain continuation replays the frozen request and locks its reference choice until confirmed',async t=>{
  let fail=true;const s=setup(t,{invoke:async(method,input,answer)=>{if(method==='selectStoryRevision'&&fail){fail=false;throw Object.assign(Error('lost receipt'),{code:'CONNECTION_UNCERTAIN'});}return answer(method,input);}});
  await s.map.open({objectId:'script',level:'history'});await s.dom.button('第二稿').onclick();s.dom.get('studio-map-continue').onclick();await s.dom.submit();
  assert.equal(s.map.isOpen,true);assert.equal(s.positions.length,0);assert.equal(s.dom.get('studio-map-carry-references').disabled,true);assert.equal(s.dom.get('studio-map-action-confirm').textContent,'核对上次操作');
  s.dom.get('studio-map-carry-references').checked=false;await s.dom.submit();const writes=s.calls.filter(c=>c.method==='selectStoryRevision');assert.equal(writes.length,2);assert.deepEqual(writes[0].input,writes[1].input);assert.equal(writes[1].input.carryReferences,true);assert.equal(s.map.isOpen,false);
});

test('retained manual directions read full drafts and resume their exact branch without selecting a saved revision',async t=>{
  const s=setup(t);await s.map.open({objectId:'script',level:'history'});const buttons=s.dom.buttons().filter(b=>b.textContent==='查看完整草稿');await buttons.at(-1).onclick();
  assert.equal(s.dom.get('studio-map-reader').textContent,'完整人工草稿\n保留第二行');assert.deepEqual(s.calls.at(-1).input,{projectId:'project',routeId:'route',objectId:'script',directionId:'earlier',revisionId:null});
  s.dom.get('studio-map-resume-direction').onclick();await s.dom.submit();assert.equal(s.calls.find(c=>c.method==='resumeStoryDirection').input.branchId,'earlier');assert.equal(s.calls.some(c=>c.method==='selectStoryRevision'),false);assert.equal(s.positions[0].directionId,'earlier');assert.equal(s.positions[0].revisionId,null);
});

test('route creation freezes the displayed route token and does not move the editor',async t=>{
  const s=setup(t);await s.map.open();s.dom.get('studio-map-new-route').onclick();s.dom.get('studio-map-name').value='门外的另一封信';s.route.token='changed-after-form';await s.dom.submit();
  const call=s.calls.find(c=>c.method==='forkStoryRoute');assert.equal(call.input.expectedToken,'frozen-source-token');assert.equal(call.input.expectedVersion,7);assert.equal(s.positions.length,0);assert.equal(s.map.isOpen,true);assert.equal(s.dom.get('studio-map-route').value,'other-route');
});

test('a late route response cannot repaint a closed map or touch a later project',async t=>{
  let resolve,waiting;const s=setup(t,{invoke:async(method,input,answer)=>{if(method==='readStoryRoute'){waiting=true;await new Promise(r=>{resolve=r;});}return answer(method,input);}});
  const opening=s.map.open();while(!waiting)await new Promise(r=>setImmediate(r));s.setView({...s.view,position:{...s.view.position,projectId:'later-project'}});s.map.close();resolve();await opening;
  assert.equal(s.dom.get('studio-story-map'),null);assert.equal(s.positions.length,0);assert.equal(s.events.includes('guard'),false);assert.equal(s.notices.length,0);
});

test('comparison reads only its two selected bodies and keeps the editor target untouched',async t=>{
  const s=setup(t);await s.map.open({objectId:'script',level:'history'});await s.dom.button('第二稿').onclick();await s.dom.get('studio-map-compare').onclick();
  assert.equal(s.dom.get('studio-map-compare-text-0').textContent,'第一稿完整原文');assert.equal(s.dom.get('studio-map-compare-text-1').textContent,'第二稿准确全文\n🙂');assert.deepEqual(s.calls.filter(c=>c.method==='readStoryRevision').map(c=>c.input.revisionId),['s2','s1']);assert.equal(s.positions.length,0);assert.equal(s.events.includes('guard'),false);
});

test('comparison can select an older page without eagerly loading the page bodies',async t=>{
  const revisions=Array.from({length:61},(_,i)=>({objectId:'script',revisionId:'r'+(61-i),branchId:'direction',versionNumber:61-i,versionName:'版本 '+(61-i),parentRevisionIds:[],inputs:[],author:{kind:'human'}}));
  const s=setup(t,{invoke:async(method,input,answer)=>{if(method==='readStoryHistory')return {objectId:'script',routeId:'route',revisions:revisions.slice(input.offset,input.offset+input.limit),directions:[],offset:input.offset,total:61};if(method==='readStoryRevision')return {...revisions.find(r=>r.revisionId===input.revisionId),content:{text:'完整正文 '+input.revisionId}};return answer(method,input);}});
  await s.map.open({objectId:'script',level:'history'});await s.dom.button('第 61 稿').onclick();await s.dom.get('studio-map-compare').onclick();
  assert.deepEqual(s.calls.filter(c=>c.method==='readStoryRevision').map(c=>c.input.revisionId),['r61','r60']);
  await s.dom.get('studio-map-compare-page-next').onclick();assert.deepEqual(s.calls.at(-1).input,{projectId:'project',routeId:'route',objectId:'script',offset:30,limit:30});
  assert.equal(s.calls.filter(c=>c.method==='readStoryRevision').length,2);
  const picker=s.dom.get('studio-map-compare-0');picker.value='revision/script/r30';picker.onchange();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(s.dom.get('studio-map-compare-text-0').textContent,'完整正文 r30');assert.equal(s.dom.get('studio-map-compare-text-1').textContent,'完整正文 r61');assert.equal(s.positions.length,0);
});

test('a navigation failure after a known successful choice keeps the map open without resubmitting the mutation',async t=>{
  const s=setup(t,{navigateResult:false});await s.map.open({objectId:'script',level:'history'});await s.dom.button('第二稿').onclick();s.dom.get('studio-map-continue').onclick();await s.dom.submit();
  assert.equal(s.calls.filter(c=>c.method==='selectStoryRevision').length,1);assert.equal(s.map.isOpen,true);assert.equal(s.dom.get('studio-map-action-dialog'),null);assert.match(s.dom.get('studio-map-status').textContent,/写作位置已保存/);assert.equal(s.dom.editor.value,'原编辑器尚未保存的文字');
});

test('reopening manuscript history focuses the active route after browsing another story',async t=>{
 const s=setup(t);await s.map.open();const select=s.dom.get('studio-map-route');select.value='other-route';await select.onchange();s.map.close();
 assert.equal(s.client.get('studio-map/project').routeId,'other-route');
 await s.map.open({objectId:'script',level:'history'});assert.equal(s.dom.get('studio-map-route').value,'route');assert.equal(s.calls.at(-1).method,'readStoryHistory');assert.equal(s.calls.at(-1).input.routeId,'route');assert.equal(s.positions.length,0);
});
