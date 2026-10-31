import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssistantRequests,configurationChoice,createStudioAssistant} from '../web/studio-assistant.js';
import {createWritingClient} from '../web/writing-client.js';
import {isSendShortcut} from '../web/studio-presentation.js';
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
    constructor(tag){this.tagName=tag.toUpperCase();this.value='';this.children=[];this.hidden=false;this.disabled=false;this.attributes={};this.textContent='';}
    setAttribute(k,v){this.attributes[k]=String(v);if(k==='id'){this.id=v;nodes.set(v,this);}if(k==='value')this.value=v;}
    prepend(...children){this.children.unshift(...children);}
    after(...children){this.children.push(...children);}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=[...children];}
    querySelector(selector){return nodes.get(selector.slice(1))??null;}
    querySelectorAll(){return [...nodes.values()];}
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
