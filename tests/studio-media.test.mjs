import test from 'node:test';
import assert from 'node:assert/strict';
import {createMediaViewState,createMediaIntentStore,mediaCandidateStatus,mediaErrorText,filterMediaRequirements,mediaPlanRequirements,mediaResumeStartInput,mediaSelectableRequests,acknowledgeMediaNote,hasUnsentMediaNotes,mediaTargetLocation} from '../web/studio-media.js';

test('late media reads cannot replace another project or a newer requirement and preserve unsent notes',()=>{
  const state=createMediaViewState();
  state.enter('project-a');const old=state.begin('plan-a');
  state.enter('project-b');const next=state.begin('plan-b');
  assert.equal(state.accept(old,{name:'wrong project'}),false);
  assert.equal(state.accept(next,{name:'current'}),true);
  state.note('candidate-a','需要更轻的呼吸声');const slow=state.begin('plan-b'),latest=state.begin('plan-c');
  assert.equal(state.accept(latest,{name:'new range'}),true);
  assert.equal(state.accept(slow,{name:'old range'}),false);
  assert.equal(state.notes.get('candidate-a'),'需要更轻的呼吸声');
  state.enter('project-a');assert.equal(state.notes.has('candidate-a'),false);
  state.enter('project-b');assert.equal(state.notes.get('candidate-a'),'需要更轻的呼吸声');
});

test('frozen media intent keeps exact input through duplicate clicks, uncertain reply and changed form',()=>{
  const records=new Map(),client={get:k=>records.get(k)??null,put:(k,v)=>v===null?records.delete(k):records.set(k,structuredClone(v)),removeIf:(k,v)=>{if(JSON.stringify(records.get(k))===JSON.stringify(v))records.delete(k);}};
  const intents=createMediaIntentStore(client),input={projectId:'p',commandId:'first',requirementIds:['need-a'],maxCalls:1,config:{model:'chosen'}};
  const frozen=intents.freeze('p','start',input);input.config.model='later';input.requirementIds.push('need-b');
  assert.equal(frozen.input.config.model,'chosen');assert.deepEqual(frozen.input.requirementIds,['need-a']);
  assert.deepEqual(intents.freeze('p','start',{projectId:'p',commandId:'second',maxCalls:7}),frozen);
  intents.uncertain('p','start');assert.equal(intents.get('p','start').phase,'unknown');
  assert.equal(intents.get('p','start').input.commandId,'first');
  intents.clear('p','start','second');assert.ok(intents.get('p','start'));
  intents.clear('p','start','first');assert.equal(intents.get('p','start'),null);
});

test('scope selection includes only explicit shots and preserves independent cue requirements',()=>{
  const rows=[{requirementId:'i1',medium:'image',shotIds:['s1'],sceneKey:'room'},{requirementId:'v2',medium:'video',shotIds:['s2'],sceneKey:'street'},{requirementId:'a1',medium:'audio',shotIds:['s1','s2'],sceneKey:null},{requirementId:'a0',medium:'audio',shotIds:[],sceneKey:null}];
  assert.deepEqual(filterMediaRequirements(rows,{shotIds:['s1']}).map(r=>r.requirementId),['i1','a1']);
  assert.deepEqual(filterMediaRequirements(rows,{medium:'audio'}).map(r=>r.requirementId),['a1','a0']);
  assert.deepEqual(filterMediaRequirements(rows,{sceneKey:'street',medium:'video'}).map(r=>r.requirementId),['v2']);
  assert.deepEqual(filterMediaRequirements(rows,{shotIds:[]}),[]);
});

test('generation recovery persists only exact settings and requires the same prepared identity after reload',async()=>{
  const records=new Map(),client={get:k=>records.get(k)??null,put:(k,v)=>records.set(k,structuredClone(v)),removeIf:(k,v)=>{if(JSON.stringify(records.get(k))===JSON.stringify(v))records.delete(k);}},intents=createMediaIntentStore(client);
  const request={schema:'media-operation/v1',medium:'image',scopes:[{planId:'plan',planRevisionId:'rev',requirementIds:['need'],contentHash:'hash'}],configuration:{profileId:'chosen',options:{size:'1536x864'}},config:{model:'frozen'},selectionMode:'manual',maxCalls:1,maxConcurrent:1,externalMaterialsAllowed:true,voiceAssignments:[],summary:{planName:'不得落入本机缓冲的剧本文字',requirements:[{description:'私人镜头正文'}]}};
  const original={projectId:'project',commandId:'original',preparationHash:'prepared',request};intents.freeze('project','start',original);intents.uncertain('project','start');
  assert.deepEqual(intents.get('project','start').input,original);assert.doesNotMatch(JSON.stringify([...records.values()]),/私人镜头正文|不得落入本机缓冲|summary/);
  const reloaded=createMediaIntentStore(client).get('project','start');assert.equal(reloaded.input.request,undefined);assert.equal(reloaded.phase,'unknown');let preparedInput;
  const restored=await mediaResumeStartInput(reloaded,async input=>{preparedInput=input;return {ready:true,preparationHash:'prepared',request};});
  assert.deepEqual(restored,original);assert.deepEqual(preparedInput.scopes,[{planId:'plan',planRevisionId:'rev',requirementIds:['need']}]);assert.equal(preparedInput.maxCalls,1);
  await assert.rejects(mediaResumeStartInput(reloaded,async()=>({ready:true,preparationHash:'changed',request})),{code:'MEDIA_PREPARATION_CHANGED'});
  await assert.rejects(mediaResumeStartInput(reloaded,async()=>({ready:false,preparationHash:'prepared',request})),{code:'MEDIA_PREPARATION_CHANGED'});
});

test('saved shot identity maps through the exact production version rather than a local draft row number',()=>{
  const version={production:{shotKeys:[{shotId:'canonical-second',key:'local-b'},{shotId:'canonical-first',key:'local-a'}]},proposal:{shots:[{shotId:'canonical-first'},{shotId:'canonical-second'}],cues:[{cueId:'effect',kind:'effect',shotIds:['canonical-second'],instruction:'门铃'}],requirements:[{requirementId:'image',medium:'image',targetType:'shot',targetId:'canonical-first'},{requirementId:'audio',medium:'audio',targetType:'cue',targetId:'effect'}]}};
  const production={shots:[{key:'local-b',sceneKey:'street'},{key:'local-a',sceneKey:'room'}],scenes:[{key:'street',title:'街道'},{key:'room',title:'房间'}]},rows=mediaPlanRequirements({},version,production);
  assert.equal(rows[0].sceneTitle,'房间');assert.equal(rows[1].sceneTitle,'街道');assert.match(rows[1].targetName,/音效/);assert.deepEqual(rows[1].shotIds,['canonical-second']);
});

test('historical candidates may choose an exact new child request without leaking another episode or revision',()=>{
  const original={requestId:'original',planId:'plan',planRevisionId:'rev',requirementIds:['need'],status:'complete'},newer={...original,requestId:'child',status:'running'},other={...newer,requestId:'another-episode',planId:'other'},old={...original,requestId:'old-revision',planRevisionId:'old'};
  assert.deepEqual(mediaSelectableRequests([original,{requestId:'group',children:[newer,other]},old,{...original,requestId:'stopped',status:'stopped'}],{planId:'plan',planRevisionId:'rev',requirementId:'need'}).map(r=>r.requestId),['original','child']);
});

test('material deep links retain the stated plan requirement and older candidate without selecting the head',()=>{
  const location={planId:'plan',planRevisionId:'frozen-plan',requirementId:'need'},view={position:{objectId:'material',revisionId:'older-candidate'},catalog:{target:{objectId:'material',revisionId:'older-candidate',materialLocation:location,state:{head:'newer-candidate'}}}};
  assert.deepEqual(mediaTargetLocation(view),{...location,objectId:'material',revisionId:'older-candidate'});
  assert.equal(mediaTargetLocation({...view,position:{objectId:'material'},catalog:{target:{...view.catalog.target,revisionId:null}}}).revisionId,null);
  assert.equal(mediaTargetLocation({position:{},catalog:{target:{objectId:'story',state:{head:'text'}}}}),null);
});

test('confirmed review notes stop warning on exit while edits made after confirmation remain unsent',()=>{
  const notes=new Map([['candidate','光线需柔和一些']]),saved=new Map();assert.equal(hasUnsentMediaNotes(notes,saved),true);
  acknowledgeMediaNote(notes,saved,'candidate','光线需柔和一些');assert.equal(hasUnsentMediaNotes(notes,saved),false);assert.equal(notes.get('candidate'),'光线需柔和一些');
  notes.set('candidate','进一步保留窗边阴影');acknowledgeMediaNote(notes,saved,'candidate','光线需柔和一些');assert.equal(hasUnsentMediaNotes(notes,saved),true);
  acknowledgeMediaNote(notes,saved,'candidate','进一步保留窗边阴影');assert.equal(hasUnsentMediaNotes(notes,saved),false);
});

test('task selection never presents a candidate as human approved or formally adopted',()=>{
  const selected={readable:true,review:'pending',adopted:false,taskUsed:true};
  assert.match(mediaCandidateStatus(selected),/本次选用/);assert.match(mediaCandidateStatus(selected),/未审阅/);assert.doesNotMatch(mediaCandidateStatus(selected),/已批准|已正式采用/);
  assert.match(mediaCandidateStatus({...selected,review:'approved'}),/已批准/);assert.doesNotMatch(mediaCandidateStatus({...selected,review:'approved'}),/已正式采用/);
  assert.match(mediaCandidateStatus({...selected,adopted:true,review:'rejected'}),/已拒用/);assert.match(mediaCandidateStatus({...selected,adopted:true,review:'rejected'}),/原采用保留/);
});

test('unknown media failure hides private provider text and preserves a readable recovery action',()=>{
  const text=mediaErrorText({code:'UNEXPECTED_PROVIDER',message:'Bearer secret-token /Users/private/key.json {"stack":123}'});
  assert.doesNotMatch(text,/secret|Users|Bearer|stack|UNEXPECTED_PROVIDER/);assert.match(text,/核对|重试/);
  assert.match(mediaErrorText({code:'CONNECTION_UNCERTAIN'}),/原请求|核对/);
  assert.match(mediaErrorText({code:'MEDIA_SELECTION_PENDING'}),/素材已返回/);assert.match(mediaErrorText({code:'MEDIA_SELECTION_PENDING'}),/不会再次生成/);
});

test('the first preview follows explicit viewing, then the film, without selecting a candidate on the director’s behalf',async()=>{
 const {mediaPreview}=await import('../web/studio-media.js');
 const frame=(id,patch={})=>({objectId:id,revisionId:'v1',readable:true,exactPlan:true,review:'pending',...patch});
 const pic=frame('a'),use=frame('b',{taskSelection:{uses:[{current:true}]}}),chosen=frame('c',{adopted:true});
 const ignored=[frame('old',{exactPlan:false}),frame('bad',{review:'rejected'}),frame('missing',{readable:false})];
 const list=[...ignored,pic,use,chosen],before=structuredClone(list);
 assert.equal(mediaPreview(list),chosen);
 assert.equal(mediaPreview(list.slice(0,-1)),use);
 assert.equal(mediaPreview(list,'a/v1'),pic);
 assert.equal(mediaPreview(list,'gone/v1',{objectId:'gone',revisionId:'v1'}),null);
 assert.equal(mediaPreview([pic]),pic);
 assert.equal(mediaPreview(ignored),null);
 assert.equal(mediaPreview(ignored,'old/v1'),ignored[0]);
 assert.deepEqual(list,before);
});
