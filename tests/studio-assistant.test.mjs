import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssistantRequests,configurationChoice,createStudioAssistant} from '../web/studio-assistant.js';
import {createWritingClient} from '../web/writing-client.js';
import {isSendShortcut} from '../web/studio-presentation.js';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {setup} from './p0b-support.mjs';
import {newId} from '../src/core.mjs';
import {hash} from '../src/contracts.mjs';
import {createDiscussionService} from '../src/discussion-service.mjs';
import {createWritingService} from '../src/writing-service.mjs';
import {controlledCreator} from '../src/controlled-creator.mjs';
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
const input={projectId:'project-a',objectId:'document-a',commandId:'original-turn',threadId:null,expectedLastTurnId:null,instruction:'Discuss this saved material',materials:[{documentId:'reference-a',revisionId:'old-revision'}],selection:{accountId:'main',accountHash:'old-account',model:'selected-model',reasoningEffort:'high',cliVersion:'1',executableHash:'cli',codeModeHostHash:'host'}};

test('discussion lost prepare reply retains original instruction, account and revision for reconciliation',async()=>{
  const calls=[];let first=true;
  const client=createWritingClient({actorId:'member-a',storage:storage(),invoke:async(method,p)=>{calls.push({method,input:p});if(method==='prepareDiscussion'){if(first){first=false;throw Object.assign(Error('lost'),{network:true});}return {thread:{threadId:'thread-a'},turn:{turnId:'original-turn',status:'prepared'}};}if(method==='startDiscussion')return {threadId:'thread-a',turnId:'original-turn',status:'running'};}});
  const requests=createAssistantRequests(client);await assert.rejects(requests.discuss(input),/lost/);
  await requests.discuss({...input,commandId:'replacement',instruction:'new text',materials:[],selection:{...input.selection,accountHash:'new-account'}});
  assert.deepEqual(calls[1],{method:'prepareDiscussion',input});
  assert.equal(client.get('discussion/project-a/document-a').input.commandId,'original-turn');
});

test('an uncertain discussion start is read and recovered, never dispatched again',async()=>{
  const calls=[];const client=createWritingClient({actorId:'member-a',storage:storage(),invoke:async(method,p)=>{calls.push(method);if(method==='prepareDiscussion')return {thread:{threadId:'thread-a'},turn:{turnId:'original-turn',status:'prepared'}};if(method==='startDiscussion')throw Object.assign(Error('lost start'),{network:true});if(method==='readDiscussion')return {thread:{threadId:'thread-a'},turns:[{turnId:'original-turn',status:'unknown'}]};if(method==='recoverDiscussion')return {turnId:'original-turn',status:'unknown'};}});
  const requests=createAssistantRequests(client);await assert.rejects(requests.discuss(input),/lost start/);await requests.discuss({...input,commandId:'next'});
  assert.equal(calls.filter(m=>m==='startDiscussion').length,1);assert.deepEqual(calls.slice(-2),['readDiscussion','recoverDiscussion']);
  assert.equal(client.get('discussion/project-a/document-a').input.commandId,'original-turn');
});

test('configuration choice requires the full current account and CLI identity',()=>{
  const account={id:'main',available:true,accountHash:'current-account',cliVersion:'2',executableHash:'cli2',codeModeHostHash:'host2',models:[{model:'actual-model',efforts:[{value:'high'}]}]};
  assert.equal(configurationChoice([account],{...input.selection,model:'actual-model'}),null);
  assert.deepEqual(configurationChoice([account],{accountId:'main',accountHash:'current-account',cliVersion:'2',executableHash:'cli2',codeModeHostHash:'host2',model:'actual-model',reasoningEffort:'high'}),{accountId:'main',accountHash:'current-account',cliVersion:'2',executableHash:'cli2',codeModeHostHash:'host2',model:'actual-model',reasoningEffort:'high'});
});

// Minimal DOM boundary for state/control tests. It does not simulate layout or
// browser rendering; the real mounted assistant and its event handlers run.
function assistantDOM(t){
  const nodes=new Map();
  class Element {
    constructor(tag){this.tagName=tag.toUpperCase();this.value='';this.children=[];this.hidden=false;this.disabled=false;this.attributes={};this.textContent='';this.scrollTop=0;this.scrollHeight=1000;this.clientHeight=300;}
    setAttribute(k,v){this.attributes[k]=String(v);if(k==='id'){this.id=v;nodes.set(v,this);}if(k==='value')this.value=v;if(k==='hidden')this.hidden=true;}
    prepend(...children){this.children.unshift(...children);}
    after(...children){this.children.push(...children);}
    before(...children){this.children.unshift(...children);}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=[...children];}
    querySelector(selector){return nodes.get(selector.slice(1))??null;}
    querySelectorAll(){return this.id==='assistant-generate-options'?this.children.filter(n=>n.tagName==='BUTTON'):[...nodes.values()];}
    getBoundingClientRect(){return {width:0};}
    set innerHTML(html){for(const match of html.matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"[^>]*>/g)){const node=new Element(match[1]);node.id=match[2];nodes.set(node.id,node);}}
  }
  const previous=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)};
  t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;});
  return {root:new Element('div'),get:id=>nodes.get(id)};
}
const account={id:'main',label:'Main',available:true,accountHash:'old-account',cliVersion:'1',executableHash:'cli',codeModeHostHash:'host',models:[{model:'selected-model',label:'Selected',defaultEffort:'high',efforts:[{value:'high'}]}]};
const assistantView=(projectId='project-a',objectId='document-a')=>({position:{projectId,objectId,directionId:'main',revisionId:'saved-a'},catalog:{project:{projectId,name:projectId},actions:['read','edit','controlAgent','executeAgent'],objects:[]},document:{document:{objectId,name:objectId},branch:{branchId:'main'},state:{head:'saved-a'}},listing:{documents:[]}});
function mountedAssistant(t,{invoke:override,catalog={objects:[]}}={}){
  const dom=assistantDOM(t),messages=[],calls=[];let sequence=0;
  const invoke=async(method,p)=>{calls.push({method,input:structuredClone(p)});if(override){const value=await override(method,p);if(value!==undefined)return value;}
    if(method==='listCreationPlans')return [];
    if(method==='readDiscussionState')return {enabled:true,mode:'synthetic',qualification:'synthetic',accounts:[account],threads:[],activeTurnIds:[]};
    if(method==='readWritingState')return {enabled:true,mode:'mock',executor:null,accountLabel:null,accounts:[account],control:{version:1},effective:null,runs:[],activeRunIds:[]};
    throw Error('Unexpected method '+method);
  };
  const client=createWritingClient({actorId:'member-a',storage:storage(),invoke,uid:()=>`command-${++sequence}`});client.put('codex-selection',input.selection);
  const assistant=createStudioAssistant({root:dom.root,client,editor:{flush:async()=>{}},notify:text=>messages.push(text),openCandidate:async()=>{},readCatalog:async input=>{calls.push({method:'catalog',input});return catalog;}});
  t.after(()=>assistant.clear());return {dom,client,assistant,messages,calls};
}

test('mount restores unsent assistant text without overwriting it from an empty DOM',async t=>{
  const {dom,client,assistant}=mountedAssistant(t);client.put('assistant-instruction/discussion/project-a/document-a','saved unsent instruction');
  await assistant.mount(assistantView());assert.equal(dom.get('assistant-instruction').value,'saved unsent instruction');assert.equal(client.get('assistant-instruction/discussion/project-a/document-a'),'saved unsent instruction');
});

test('switching assistant object and project preserves each scope input and refresh restores the right one',async t=>{
  const {dom,client,assistant}=mountedAssistant(t),a=assistantView(),b=assistantView('project-b','document-b');client.put('assistant-instruction/discussion/project-b/document-b','B saved instruction');
  await assistant.mount(a);dom.get('assistant-instruction').value='A unsent instruction';dom.get('assistant-instruction').oninput();
  await assistant.mount(b);assert.equal(dom.get('assistant-instruction').value,'B saved instruction');assert.equal(client.get('assistant-instruction/discussion/project-a/document-a'),'A unsent instruction');
  dom.get('assistant-instruction').value='B newer instruction';dom.get('assistant-instruction').oninput();await assistant.refresh();assert.equal(dom.get('assistant-instruction').value,'B newer instruction');
  await assistant.mount(a);assert.equal(dom.get('assistant-instruction').value,'A unsent instruction');
  assistant.preserve();assistant.clear();await assistant.mount(b);assert.equal(dom.get('assistant-instruction').value,'B newer instruction');
});

test('discussion and writing inputs remain separate through mode changes and a fresh mount',async t=>{
  const {dom,client,assistant}=mountedAssistant(t);client.put('assistant-instruction/discussion/project-a/document-a','discussion saved');client.put('instruction/project-a/document-a','legacy writing saved');
  await assistant.mount(assistantView());assert.equal(dom.get('assistant-instruction').value,'discussion saved');
  dom.get('assistant-mode-writing').onclick();assert.equal(dom.get('assistant-instruction').value,'legacy writing saved');dom.get('assistant-instruction').value='writing unsent';dom.get('assistant-instruction').oninput();
  dom.get('assistant-mode-discussion').onclick();assert.equal(dom.get('assistant-instruction').value,'discussion saved');
  assistant.clear();await assistant.mount(assistantView());assert.equal(dom.get('assistant-instruction').value,'discussion saved');dom.get('assistant-mode-writing').onclick();assert.equal(dom.get('assistant-instruction').value,'writing unsent');assert.equal(client.get('instruction/project-a/document-a'),'writing unsent');
});

test('late A catalog results cannot replace B assistant text or change its recovery key',async t=>{
  let release;const blocked=new Promise(resolve=>{release=resolve;});
  const {dom,client,assistant}=mountedAssistant(t,{invoke:async(method,p)=>{if(method==='readWritingState'&&p.projectId==='project-a'){await blocked;return {enabled:true,mode:'mock',accounts:[account],control:{version:1},runs:[],activeRunIds:[]};}}});
  client.put('assistant-instruction/discussion/project-a/document-a','A saved');client.put('assistant-instruction/discussion/project-b/document-b','B saved');
  const a=assistant.mount(assistantView());await assistant.mount(assistantView('project-b','document-b'));
  dom.get('assistant-instruction').value='B latest unsent';dom.get('assistant-instruction').oninput();release();await a;
  assert.equal(dom.get('assistant-instruction').value,'B latest unsent');assert.equal(client.get('assistant-instruction/discussion/project-a/document-a'),'A saved');assert.equal(client.get('assistant-instruction/discussion/project-b/document-b'),'B latest unsent');
});

test('lost writing start reply is reconciled to a known outcome before a later click can create a new run',async t=>{
  let run=null,starts=0;
  const {dom,client,assistant,calls}=mountedAssistant(t,{invoke:async(method,p)=>{
    if(method==='readWritingState')return {enabled:true,mode:'mock',accounts:[account],control:{version:1},runs:run?[run]:[],activeRunIds:[]};
    if(method==='prepareWriting'){run={runId:p.commandId,status:'open',events:[],workItems:[{status:'ready',attempts:[],candidateId:null}]};return {runId:run.runId,replayed:false};}
    if(method==='startWriting'){starts++;run={...run,status:'completed',workItems:[{status:'succeeded',candidateId:'candidate-a',attempts:[{status:'succeeded',runtime:{status:'succeeded'}}]}]};if(starts===1)throw Object.assign(Error('lost accepted start reply'),{network:true});return {runId:run.runId,replayed:false};}
    if(method==='readWritingOutcome')return {run,candidates:[{candidateId:'candidate-a',revisionId:'result-a'}]};
    if(method==='recoverWriting')return {status:'succeeded'};
  }});
  client.put('materials/project-a/document-a',{'reference-a':{selected:true,revisionId:'old-revision'}});await assistant.mount(assistantView());dom.get('assistant-mode-writing').onclick();dom.get('assistant-instruction').value='write first';dom.get('assistant-instruction').oninput();await dom.get('assistant-send').onclick();
  const original=client.get('writing/project-a/document-a');assert.ok(original);assert.equal(starts,1);
  dom.get('assistant-instruction').value='write next';dom.get('assistant-instruction').oninput();await dom.get('assistant-send').onclick();
  assert.equal(client.get('writing/project-a/document-a'),null);assert.equal(starts,1);assert.equal(calls.filter(c=>c.method==='prepareWriting').length,1);assert.ok(calls.some(c=>c.method==='readWritingOutcome'&&c.input.runId===original.commandId));
  await dom.get('assistant-send').onclick();assert.equal(starts,2);const preparations=calls.filter(c=>c.method==='prepareWriting');assert.notEqual(preparations[1].input.commandId,original.commandId);assert.equal(preparations[1].input.instruction,'write next');
});

test('unknown writing outcome keeps the original pending request and never starts a replacement',async t=>{
  const pending={projectId:'project-a',objectId:'document-a',commandId:'unknown-original',instruction:'first'},run={runId:'unknown-original',status:'open',events:[],workItems:[{status:'interrupted',candidateId:null,attempts:[{status:'interrupted',runtime:{status:'unknown'}}]}]};
  const {dom,client,assistant,calls}=mountedAssistant(t,{invoke:async method=>{
    if(method==='readWritingState')return {enabled:true,mode:'mock',accounts:[account],control:{version:1},runs:[run],activeRunIds:[]};if(method==='readWritingOutcome')return {run,candidates:[]};if(method==='recoverWriting')return {status:'unknown'};
  }});
  client.put('writing/project-a/document-a',pending);await assistant.mount(assistantView());dom.get('assistant-mode-writing').onclick();dom.get('assistant-instruction').value='different instruction';await dom.get('assistant-send').onclick();await dom.get('assistant-send').onclick();
  assert.deepEqual(client.get('writing/project-a/document-a'),pending);assert.equal(calls.filter(c=>['startWriting','prepareWriting'].includes(c.method)).length,0);
});

test('send shortcut respects composition, plain Return and modifier intent',()=>{
  const key={key:'Enter',metaKey:false,ctrlKey:false,shiftKey:false,altKey:false,isComposing:false,keyCode:13};
  assert.equal(isSendShortcut(key),false);
  for(const modifier of ['metaKey','ctrlKey']){
    const shortcut={...key,[modifier]:true};assert.equal(isSendShortcut(shortcut),true);
    for(const patch of [{isComposing:true},{keyCode:229},{shiftKey:true},{altKey:true},{key:'a'}])assert.equal(isSendShortcut({...shortcut,...patch}),false);
  }
});

test('keyboard and button share one discussion dispatch and preserve text entered while sending',async t=>{
  let release,started=false;const blocked=new Promise(resolve=>{release=resolve;});
  const thread={threadId:'thread-a',selection:input.selection,title:'这场重逢怎么写？'},turn={turnId:'turn-a',sequence:1,instruction:'这场重逢怎么写？',status:'completed',assistantText:'先把冲突放进动作里。',materials:[]};
  const {dom,assistant,calls}=mountedAssistant(t,{invoke:async(method)=>{
    if(method==='readDiscussionState')return {enabled:true,mode:'synthetic',accounts:[account],threads:started?[thread]:[],activeTurnIds:[]};
    if(method==='prepareDiscussion')return {thread,turn:{...turn,status:'prepared'}};
    if(method==='startDiscussion'){started=true;await blocked;return {threadId:thread.threadId,turnId:turn.turnId,status:'completed'};}
    if(method==='readDiscussion')return {thread,turns:[turn]};
  }});
  await assistant.mount(assistantView());dom.get('assistant-instruction').value=turn.instruction;dom.get('assistant-instruction').oninput();
  let prevented=0;const key={key:'Enter',metaKey:true,ctrlKey:false,isComposing:false,preventDefault(){prevented++;}};
  const sending=dom.get('assistant-instruction').onkeydown(key);await new Promise(r=>setImmediate(r));
  assert.equal(dom.get('assistant-send').disabled,true);await dom.get('assistant-send').onclick();await dom.get('assistant-instruction').onkeydown({...key,metaKey:false,ctrlKey:true});
  dom.get('assistant-instruction').value='下一轮想追问的一句话';dom.get('assistant-instruction').oninput();release();await sending;
  assert.equal(prevented,2);assert.equal(calls.filter(c=>c.method==='prepareDiscussion').length,1);assert.equal(calls.filter(c=>c.method==='startDiscussion').length,1);
  assert.equal(dom.get('assistant-instruction').value,'下一轮想追问的一句话');
  const firstRenderedTurn=dom.get('assistant-transcript').children[0];await assistant.refresh();assert.equal(dom.get('assistant-transcript').children[0],firstRenderedTurn);
});

test('reentry restores usable presentation controls while preserving execution permissions',async t=>{
  const {dom,assistant}=mountedAssistant(t);await assistant.mount(assistantView());assistant.clear();
  assert.equal(dom.get('assistant-history-toggle').disabled,true);await assistant.mount({...assistantView(),catalog:{...assistantView().catalog,actions:['read']}});
  for(const id of ['assistant-history-toggle','assistant-configuration-toggle','assistant-materials-toggle'])assert.equal(dom.get(id).disabled,false);
  assert.equal(dom.get('assistant-send').disabled,true);assert.equal(dom.get('assistant-account').disabled,true);
});

test('returning from a note preserves unsent writing and restores the source discussion account without sending',async t=>{
  const alternate={...account,id:'alt',accountHash:'alternate-account'},selection={...input.selection,accountId:'alt',accountHash:'alternate-account'},thread={threadId:'source-thread',selection,title:'原讨论'};
  const {dom,client,assistant,calls}=mountedAssistant(t,{invoke:async method=>{
    if(method==='readDiscussionState')return {enabled:true,mode:'synthetic',accounts:[account,alternate],threads:[thread],activeTurnIds:[]};
    if(method==='readWritingState')return {enabled:true,mode:'mock',accounts:[account,alternate],control:{version:1},runs:[],activeRunIds:[]};
    if(method==='readDiscussion')return {thread,turns:[]};
  }});
  await assistant.mount(assistantView());dom.get('assistant-mode-writing').onclick();dom.get('assistant-instruction').value='尚未发送的写作想法';
  await assistant.openNoteSource({projectId:'project-a',objectId:'document-a',threadId:'source-thread',turnId:'source-turn'});
  assert.equal(client.get('assistant-instruction/writing/project-a/document-a'),'尚未发送的写作想法');
  assert.equal(client.get('codex-selection').accountHash,'alternate-account');
  assert.equal(client.get('discussion-thread/project-a/document-a/alternate-account'),'source-thread');
  assert.equal(calls.filter(c=>/^(prepare|start)/.test(c.method)).length,0);
});

test('switching manuscript does not read every reference body; opening the reference sheet loads them on demand',async t=>{
 const source={document:{objectId:'reference-a',name:'参考稿'},revisions:[{revisionId:'saved-r',content:{text:'准确参考正文'}}],state:{head:'saved-r',selection:null}};const s=mountedAssistant(t,{catalog:{objects:[{kind:'Document',type:'story',objectId:'reference-a'}]},invoke:async(method)=>method==='readDocument'?source:undefined}),view=assistantView();view.listing.documents=[source.document];await s.assistant.mount(view);assert.equal(s.calls.filter(c=>c.method==='catalog'||c.method==='readDocument').length,0);await s.dom.get('assistant-materials-toggle').onclick();assert.equal(s.calls.filter(c=>c.method==='readDocument').length,1);assert.ok(s.dom.get('assistant-materials').children.length>0);
});

test('late reference bodies and creation-plan failures cannot change the next manuscript or its notices',async t=>{
 let release,rejectPlan;const blocked=new Promise(resolve=>{release=resolve;}),planFailure=new Promise((_,reject)=>{rejectPlan=reject;}),source={document:{objectId:'reference-a',name:'只能属于旧稿A的参考'},revisions:[],state:{head:null,selection:null}};
 const s=mountedAssistant(t,{catalog:{objects:[{kind:'Document',type:'story',objectId:'reference-a'}]},invoke:async method=>{if(method==='readDocument'){await blocked;return source;}}}),a=assistantView();a.listing.documents=[source.document];a.creationPlansTask=planFailure;await s.assistant.mount(a);const loading=s.dom.get('assistant-materials-toggle').onclick();await new Promise(r=>setImmediate(r));await s.assistant.mount({...assistantView('project-b','document-b'),creationPlans:[]});s.dom.get('assistant-instruction').value='B的未发送内容';s.dom.get('assistant-instruction').oninput();release();rejectPlan(Error('旧A计划失败不得显示到B'));await loading;await new Promise(r=>setImmediate(r));assert.equal(s.dom.get('assistant-instruction').value,'B的未发送内容');assert.ok(!s.messages.some(m=>m.includes('旧A计划失败')));assert.ok(!s.dom.get('assistant-materials').children.some(row=>row.children?.some(c=>c.textContent==='只能属于旧稿A的参考')));
});

test('a failed reference-sheet read from the previous manuscript cannot notify over the next one',async t=>{let reject;const failure=new Promise((_,r)=>{reject=r;}),s=mountedAssistant(t,{catalog:{objects:[{kind:'Document',type:'story',objectId:'reference-a'}]},invoke:async method=>method==='readDocument'?failure:undefined}),view=assistantView();view.listing.documents=[{objectId:'reference-a'}];await s.assistant.mount(view);const opening=s.dom.get('assistant-materials-toggle').onclick();await new Promise(r=>setImmediate(r));await s.assistant.mount(assistantView('project-b','document-b'));const count=s.messages.length;reject(Error('old reference read failed'));await opening;assert.equal(s.messages.length,count);});

test('oversized discussion references explain how to reduce input while preserving the composer',async t=>{
 const s=mountedAssistant(t,{invoke:async method=>{if(method==='prepareDiscussion')throw Object.assign(Error('DISCUSSION_INPUT_LIMIT'),{code:'DISCUSSION_INPUT_LIMIT'});}});await s.assistant.mount(assistantView());s.dom.get('assistant-instruction').value='继续保留我的创作要求';await s.dom.get('assistant-send').onclick();assert.match(s.messages.at(-1),/取消回复引用|减少参考/);assert.equal(s.dom.get('assistant-instruction').value,'继续保留我的创作要求');
});

const routeView=(routeId='route-a',isDefault=true)=>{const v=assistantView();return {...v,position:{...v.position,routeId},catalog:{...v.catalog,storyRoute:{routeId,isDefault,name:isDefault?'原故事':'B 故事'}},storyLazy:true,creationPlans:[]};};
test('default route restores legacy conversation text, exact materials, thread, quoted reply and scroll once',async t=>{
  const thread={threadId:'legacy-thread',selection:input.selection,title:'旧讨论'},turn={turnId:'legacy-turn',sequence:1,status:'completed',instruction:'原问题',assistantText:'原答复',materials:[]};
  const s=mountedAssistant(t,{invoke:async method=>{
    if(method==='readDiscussionState')return {enabled:true,mode:'synthetic',accounts:[account],threads:[thread],activeTurnIds:[]};
    if(method==='readDiscussion')return {thread,turns:[turn]};
  }}),old='project-a/document-a',current='project-a/route-a/document-a';
  s.client.put('assistant-instruction/discussion/'+old,'升级前尚未发送的问题');s.client.put('discussion-materials/'+old,{'reference-a':{revisionId:'exact-old-reference',selected:true}});
  s.client.put('discussion-thread/'+old+'/old-account',thread.threadId);s.client.put('discussion-reply/'+old+'/'+thread.threadId,{threadId:thread.threadId,turnId:turn.turnId});s.client.put('assistant-scroll/discussion/'+old+'/'+thread.threadId,147);
  await s.assistant.mount(routeView());assert.equal(s.dom.get('assistant-instruction').value,'升级前尚未发送的问题');assert.equal(s.dom.get('assistant-thread').value,thread.threadId);assert.equal(s.dom.get('assistant-materials-toggle').textContent,'资料 1 份');assert.equal(s.dom.get('assistant-reply-reference').hidden,false);assert.equal(s.dom.get('studio-assistant-content').scrollTop,147);
  assert.deepEqual(s.client.get('discussion-materials/'+current),{'reference-a':{revisionId:'exact-old-reference',selected:true}});assert.equal(s.calls.filter(c=>c.method==='readWritingState'||c.method==='refreshDiscussionConfiguration').length,0);
  s.dom.get('assistant-reply-cancel').onclick();s.dom.get('assistant-new-discussion').onclick();s.assistant.clear();await s.assistant.mount(routeView());assert.equal(s.dom.get('assistant-instruction').value,'');assert.equal(s.dom.get('assistant-thread').value,'');
  s.dom.get('assistant-thread').value=thread.threadId;await s.dom.get('assistant-thread').onchange();assert.equal(s.dom.get('assistant-reply-reference').hidden,true,'cleared reply must not return from its old key');
});

test('only authoritative default routes import old assistant state and newer route values always win',async t=>{
  const s=mountedAssistant(t),old='project-a/document-a',a='project-a/route-a/document-a';
  for(const key of ['assistant-instruction/discussion/','assistant-instruction/writing/','instruction/'])s.client.put(key+old,'旧输入');
  s.client.put('writing/'+old,{projectId:'project-a',objectId:'document-a',commandId:'legacy-write',instruction:'旧写作'});s.client.put('discussion/'+old,{input,phase:'prepare'});s.client.put('discussion-materials/'+old,{'reference-a':{revisionId:'old',selected:true}});
  await s.assistant.mount(routeView('route-b',false));assert.equal(s.dom.get('assistant-instruction').value,'');assert.equal(s.dom.get('assistant-materials-toggle').textContent,'＋ 资料');assert.equal(s.dom.get('assistant-legacy-writing')?.hidden,true);assert.equal(s.client.get('discussion/project-a/route-b/document-a'),null);assert.equal(s.client.get('writing/project-a/route-b/document-a'),null);
  const untrusted=routeView();delete untrusted.catalog.storyRoute;await s.assistant.mount(untrusted);assert.equal(s.dom.get('assistant-instruction').value,'');assert.equal(s.dom.get('assistant-legacy-writing')?.hidden,true);
  s.assistant.clear();s.client.put('assistant-instruction/discussion/'+a,'新路线已有输入');s.client.put('discussion-materials/'+a,{});const newer={input:{...input,routeId:'route-a',commandId:'new-route-command'},phase:'prepare'};s.client.put('discussion/'+a,newer);
  await s.assistant.mount(routeView());assert.equal(s.dom.get('assistant-instruction').value,'新路线已有输入');assert.equal(s.dom.get('assistant-materials-toggle').textContent,'＋ 资料');assert.deepEqual(s.client.get('discussion/'+a),newer);
  s.dom.get('assistant-new-discussion').onclick();s.assistant.clear();await s.assistant.mount(routeView());assert.equal(s.client.get('discussion/'+a),null);assert.equal(s.dom.get('assistant-instruction').value,'');
});

test('default legacy writing recovery preserves input and references and never starts another run after a lost accepted reply',async t=>{
  const pending={...input,commandId:'legacy-write',expectedHead:'saved-a',maxCalls:1,expectedControlVersion:1,expiresAt:null},run={runId:'legacy-write',status:'completed',events:[],workItems:[{status:'succeeded',candidateId:'candidate-a',attempts:[{runtime:{status:'succeeded'}}]}]};
  const s=mountedAssistant(t,{invoke:async(method,p)=>{
    if(method==='readWritingPreparation')return {recorded:true,runId:pending.commandId,steps:['preparation','authorization']};
    if(method==='readWritingOutcome'){assert.deepEqual(p,{projectId:'project-a',objectId:'document-a',runId:'legacy-write'});return {run,candidates:[{candidateId:'candidate-a',revisionId:'saved-output'}]};}
    if(/^(prepare|start)/.test(method))throw Error('legacy recovery must not generate');
  }}),old='project-a/document-a',current='project-a/route-a/document-a';
  s.client.put('writing/'+old,pending);s.client.put('assistant-instruction/discussion/'+old,'保留聊天输入');s.client.put('instruction/'+old,'旧写作尚未发送的要求');s.client.put('materials/'+old,{'reference-a':{revisionId:'frozen-reference',selected:true,baseline:'fixed'}});
  await s.assistant.mount(routeView());assert.equal(s.dom.get('assistant-modes').hidden,true);assert.equal(s.dom.get('assistant-legacy-writing')?.hidden,false);assert.equal(s.calls.some(c=>c.method==='readWritingState'),false);
  await s.dom.get('assistant-legacy-writing').onclick();assert.equal(s.dom.get('assistant-instruction').value,'旧写作尚未发送的要求');assert.equal(s.dom.get('assistant-materials-toggle').textContent,'资料 1 份');assert.deepEqual(s.client.get('writing/'+current),pending);
  await s.dom.get('assistant-send').onclick();assert.equal(s.client.get('writing/'+current),null);assert.equal(s.calls.filter(c=>/^(prepare|start)/.test(c.method)).length,0);assert.equal(s.calls.filter(c=>c.method==='readWritingState').length,0);assert.equal(s.dom.get('assistant-send').disabled,true);
  await s.dom.get('assistant-legacy-writing').onclick();assert.equal(s.dom.get('assistant-instruction').value,'保留聊天输入');s.assistant.clear();await s.assistant.mount(routeView());assert.equal(s.client.get('writing/'+current),null,'settled legacy request must not reappear');
  await s.assistant.mount(routeView('route-b',false));assert.equal(s.dom.get('assistant-legacy-writing').hidden,true);
});

test('default legacy discussion replays the original accepted envelope through Core without changing its fingerprint',async t=>{
  const parent=resolve('tmp/u2/sm/unit');mkdirSync(parent,{recursive:true});const f=setup(t,parent),actorId=f.members[0].actorId,session=f.core.openReviewSession(f.projectId,actorId),objectId=f.core.execute(f.command('createDocument',{name:'旧讨论正文',purpose:'script',episodeId:null})).objectId,revision=f.revision(objectId,'升级前保存的准确正文');
  const route=f.core.queryForMember({projectId:f.projectId,type:'storyRoutes',homeBranchId:f.branch},session).routes[0],selection={accountId:'main',accountHash:hash('legacy-account'),cliVersion:'1',executableHash:hash('legacy-cli'),codeModeHostHash:hash('legacy-host'),model:'synthetic',reasoningEffort:'high'},entry={projectId:f.projectId,actorId,branchId:f.branch,session,actions:['controlAgent','executeAgent']};
  let starts=0;const service=createDiscussionService({core:f.core,runtime:{mode:'synthetic',resolve:async()=>({mode:'synthetic'})},start:async({turn})=>{starts++;return {completion:Promise.resolve({status:'completed',nativeTurnId:'synthetic-'+turn.turnId,assistantText:'合成旧请求的唯一答复',diagnostic:null})};}});t.after(()=>service.close());
  const original={projectId:f.projectId,objectId,commandId:newId(),threadId:null,expectedLastTurnId:null,selection,instruction:'升级前已经受理但回执丢失',materials:[{documentId:objectId,revisionId:revision.revisionId}]},accepted=await service.invoke('prepareDiscussion',original,entry),s=mountedAssistant(t,{invoke:(method,p)=>/^((read|prepare|start|recover|cancel)Discussion)/.test(method)?service.invoke(method,p,entry):undefined});
  s.client.put('codex-selection',selection);s.client.put('discussion/'+f.projectId+'/'+objectId,{input:original,phase:'prepare'});const base=assistantView(f.projectId,objectId),v={...base,position:{...base.position,directionId:f.branch,routeId:route.routeId},catalog:{...base.catalog,storyRoute:route},document:{...base.document,branch:{branchId:f.branch}},storyLazy:true,creationPlans:[]};
  await s.assistant.mount(v);assert.equal(s.dom.get('assistant-send').textContent,'核对上次操作');await s.dom.get('assistant-send').onclick();await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(s.calls.find(c=>c.method==='prepareDiscussion')?.input,original);assert.equal(starts,1);const read=await service.invoke('readDiscussion',{projectId:f.projectId,objectId,routeId:route.routeId,threadId:accepted.thread.threadId},entry);assert.equal(read.turns.length,1);assert.equal(read.turns[0].snapshot.schema,'discussion-snapshot/v1');assert.equal(read.turns[0].assistantText,'合成旧请求的唯一答复');
  const originalPrepared=s.client.get('discussion-original/'+original.commandId);assert.deepEqual(originalPrepared.input,original);assert.equal(Object.hasOwn(originalPrepared.input,'routeId'),false);
});

test('late legacy prepare cannot replace a newer route request or change the next route composer',async t=>{
  let release;const blocked=new Promise(resolve=>{release=resolve;}),s=mountedAssistant(t,{invoke:async method=>{
    if(method==='prepareDiscussion'){await blocked;return {thread:{threadId:'legacy-thread'},turn:{turnId:'legacy-turn',status:'prepared'}};}
    if(method==='startDiscussion')throw Error('navigation must leave the prepared legacy request unstarted');
  }}),current='discussion/project-a/route-a/document-a',original={input,phase:'prepare'},replacement={input:{...input,routeId:'route-a',commandId:'newer-pending'},phase:'prepare'};
  s.client.put('discussion/project-a/document-a',original);await s.assistant.mount(routeView());const sending=s.dom.get('assistant-send').onclick();await new Promise(resolve=>setImmediate(resolve));s.client.put(current,replacement);
  await s.assistant.mount(routeView('route-b',false));s.dom.get('assistant-instruction').value='B 的未发送输入';s.dom.get('assistant-instruction').oninput();const notices=s.messages.length;release();await sending;
  assert.deepEqual(s.client.get(current),replacement);assert.equal(s.client.get('discussion/project-a/route-b/document-a'),null);assert.equal(s.dom.get('assistant-instruction').value,'B 的未发送输入');assert.equal(s.messages.length,notices);assert.equal(s.calls.some(c=>c.method==='startDiscussion'),false);
  assert.deepEqual(s.client.get('discussion-original/'+input.commandId).input,input);
});

test('late legacy writing result preserves a newer pending record and cannot render into B',async t=>{
  let release;const blocked=new Promise(resolve=>{release=resolve;}),old={projectId:'project-a',objectId:'document-a',commandId:'old-run',instruction:'旧要求'},replacement={...old,commandId:'newer-run'},run={runId:'old-run',status:'completed',events:[],workItems:[{status:'succeeded',candidateId:'old-candidate',attempts:[{runtime:{status:'succeeded'}}]}]},s=mountedAssistant(t,{invoke:async method=>{
    if(method==='readWritingPreparation'){await blocked;return {recorded:true,runId:'old-run'};}
    if(method==='readWritingOutcome')return {run,candidates:[]};
  }}),key='writing/project-a/route-a/document-a';s.client.put('writing/project-a/document-a',old);await s.assistant.mount(routeView());s.dom.get('assistant-legacy-writing').onclick();const checking=s.dom.get('assistant-send').onclick();await new Promise(resolve=>setImmediate(resolve));s.client.put(key,replacement);await s.assistant.mount(routeView('route-b',false));const notices=s.messages.length;release();await checking;
  assert.deepEqual(s.client.get(key),replacement);assert.equal(s.dom.get('assistant-writing-status').textContent,'');assert.equal(s.dom.get('assistant-legacy-writing').hidden,true);assert.equal(s.messages.length,notices);assert.equal(s.calls.some(c=>/^(prepare|start|recover)Writing$/.test(c.method)),false);
});

test('late confirmation that legacy writing never began cannot remove a replacement request',async t=>{
  let release;const blocked=new Promise(resolve=>{release=resolve;}),old={projectId:'project-a',objectId:'document-a',commandId:'old-run',instruction:'旧要求'},replacement={...old,commandId:'newer-run'},s=mountedAssistant(t,{invoke:async method=>{if(method==='readWritingPreparation'){await blocked;return {recorded:false,runId:null};}}}),key='writing/project-a/route-a/document-a';
  s.client.put('writing/project-a/document-a',old);await s.assistant.mount(routeView());s.dom.get('assistant-legacy-writing').onclick();const cancel=s.dom.get('assistant-discard-writing').onclick();await new Promise(resolve=>setImmediate(resolve));s.client.put(key,replacement);release();await cancel;assert.deepEqual(s.client.get(key),replacement);assert.equal(s.calls.some(c=>/^(prepare|start|recover)Writing$/.test(c.method)),false);
});

test('legacy writing accepted before upgrade is reconciled through its real run without another authorization or executor call',async t=>{
  const parent=resolve('tmp/u2/sm/unit');mkdirSync(parent,{recursive:true});const f=setup(t,parent),actorId=f.members[0].actorId,session=f.core.openReviewSession(f.projectId,actorId),objectId=f.core.execute(f.command('createDocument',{name:'原写作稿',purpose:'script',episodeId:null})).objectId,revision=f.revision(objectId,'旧写作的准确起点');
  const route=f.core.queryForMember({projectId:f.projectId,type:'storyRoutes',homeBranchId:f.branch},session).routes[0],entry={projectId:f.projectId,actorId,branchId:f.branch,session,actions:['controlAgent','executeAgent']},executor={id:'codex-cli',version:'0.160.1',model:'synthetic'};
  let starts=0;const service=createWritingService({core:f.core,runtime:{mode:'synthetic',executor},start:async({core,policy,binding,commandId})=>{
    starts++;const host=core.controlledExecutionHost(policy),run=host.execute(f.command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},{commandId})),workerId='synthetic-legacy-writer',attempt=host.execute(f.command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));host.submit(f.command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
    const port=controlledCreator({core,projectId:f.projectId,policy,runId:run.runId,attemptId:attempt.attemptId,leaseKey:attempt.leaseKey,workerId,provenance:{executorId:executor.id,adapterVersion:'mcp-1',cliVersion:executor.version,model:executor.model,sessionId:'synthetic-legacy'}}),context=await port.call({tool:'readContext',arguments:{}});await port.call({tool:'submitCandidate',arguments:{requestId:context.requestId,output:{schema:'text/v1',text:'原写作的唯一合成结果'},sources:context.sources}});return {runId:run.runId,completion:Promise.resolve({synthetic:true}),cancel:()=>{}};
  }});t.after(()=>service.close());
  const request={projectId:f.projectId,objectId,commandId:newId(),expectedHead:revision.revisionId,expectedControlVersion:0,instruction:'升级前明确写作',materials:[{documentId:objectId,revisionId:revision.revisionId,descendants:false}],maxCalls:1,expiresAt:null};await service.invoke('prepareWriting',request,entry);await service.invoke('startWriting',{projectId:f.projectId,objectId,runId:request.commandId},entry);await new Promise(resolve=>setImmediate(resolve));const before=f.query('projectControl'),runs=f.query('executionRuns'),revisions=f.query('revisions',{objectId});
  const s=mountedAssistant(t,{invoke:(method,p)=>/Writing/.test(method)?service.invoke(method,p,entry):undefined}),base=assistantView(f.projectId,objectId),view={...base,position:{...base.position,directionId:f.branch,routeId:route.routeId},catalog:{...base.catalog,storyRoute:route},document:{...base.document,branch:{branchId:f.branch}},storyLazy:true,creationPlans:[]};s.client.put('writing/'+f.projectId+'/'+objectId,request);
  await s.assistant.mount(view);s.dom.get('assistant-legacy-writing').onclick();assert.equal(s.dom.get('assistant-instruction').value,request.instruction);assert.equal(s.dom.get('assistant-materials-toggle').textContent,'资料 1 份');await s.dom.get('assistant-send').onclick();assert.equal(s.client.get('writing/'+f.projectId+'/'+route.routeId+'/'+objectId),null);assert.equal(starts,1);assert.deepEqual(f.query('projectControl'),before);assert.deepEqual(f.query('executionRuns'),runs);assert.deepEqual(f.query('revisions',{objectId}),revisions);assert.equal(s.calls.some(c=>['readWritingState','prepareWriting','startWriting'].includes(c.method)),false);
});

test('reading past discussions offline needs no model, with one account visible at a time and no configuration change',async t=>{
  const threads=[{threadId:'board',updatedAt:6,title:'椅子还留着吗？',selection:input.selection},
    {threadId:'shop',updatedAt:2,title:'招牌的光',selection:{...input.selection,accountId:'alt',accountHash:'other'}}];
  const {dom,client,assistant,calls}=mountedAssistant(t,{invoke:async(method,p)=>{
    if(method==='readDiscussionState')return {enabled:false,accounts:[],threads,activeTurnIds:[]};
    if(method==='readDiscussion')return {thread:threads.find(t=>t.threadId===p.threadId),turns:[]};
  }});
  client.put('codex-selection',null);
  await assistant.mount(routeView());dom.get('assistant-history-toggle').onclick();
  const shown=()=>dom.get('assistant-history-preview').children.map(n=>n.attributes['data-thread-id']);
  assert.deepEqual(shown(),['board']);
  const filter=dom.get('assistant-history-filter');filter.value='alt';filter.onchange();
  assert.deepEqual(shown(),['shop']);
  await dom.get('assistant-history-preview').children[0].onclick();
  assert.equal(dom.get('assistant-thread').value,'shop');assert.equal(dom.get('assistant-history').hidden,true);
  assert.equal(client.get('codex-selection'),null);assert.equal(dom.get('assistant-send').disabled,true);
  assert.equal(calls.find(c=>c.method==='readDiscussion').input.threadId,'shop');
  assert(!calls.some(c=>/^(refresh|prepare|start)/.test(c.method)));
});

test('assistant follows a visible discussion, suspends when closed and stops once the reply arrives',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let active=true,readCount=0,offline=false;
  const {assistant,dom}=mountedAssistant(t,{invoke(method){
    if(method!=='readDiscussionState')return;
    readCount++;
    if(offline)throw Error('offline');
    return {enabled:true,mode:'synthetic',accounts:[account],threads:[],activeTurnIds:active?['turn']:[]};
  }});
  dom.root.getBoundingClientRect=()=>({width:320});
  const tick=async ms=>{t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve));};
  await assistant.mount(assistantView());assert.equal(readCount,1);
  offline=true;await tick(3000);assert.equal(readCount,2);
  await tick(3000);assert.equal(readCount,2);
  offline=false;await tick(3000);assert.equal(readCount,3);
  assistant.setVisible(false);await tick(60000);assert.equal(readCount,3);
  assistant.setVisible(true);await tick(0);assert.equal(readCount,4);
  active=false;await tick(3000);assert.equal(readCount,5);
  await tick(60000);assert.equal(readCount,5);
});
