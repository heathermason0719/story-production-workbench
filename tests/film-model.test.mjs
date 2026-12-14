import test from 'node:test';
import assert from 'node:assert/strict';
import {readFilm} from '../web/studio-film-session.js';
import {chooseCut,chooseScript,manuscript,projectTitle,filmLibrary,screenplaySource} from '../web/studio-film-model.js';

const current={objectId:'this',name:'同名',revisionId:'wood',branchId:'writing',purpose:'script',episodeId:'episode2',routeVersion:9};
const other={...current,objectId:'other',branchId:'otherWriting',revisionId:'otherHead',episodeId:'episode1'};
const docs=[{...current,trashed:true,objectId:'trash'},other,current];
const cut=(id,documentId,revisionId)=>({id,sources:[{documentId,revisionId}]});
const record={project:{projectId:'film'},document:current,story:{revisionId:'wood',branchId:'writing',documentVersion:9},directions:[
 {branchId:'otherWriting',draft:{text:'another branch'}},{branchId:'writing',head:'wood',draft:{version:7,baseRevisionId:'wood',text:'再等两秒，才关灯。'}}],
 revisions:[{revisionId:'newer',content:{text:'照片'}},{revisionId:'wood',content:{text:'木板'},inputs:[]}]};

test('the director returns to the remembered cut even when a newer one uses today’s script',()=>{
 const cuts=[cut('new','this','wood'),cut('my-cut','this','photo'),cut('other','other','otherHead')];
 assert.equal(chooseCut(cuts,current,'my-cut',docs)?.id,'my-cut');
 assert.equal(chooseCut(cuts,current,null,docs)?.id,'new');
 assert.equal(chooseCut(cuts.slice(1),current,null,docs)?.id,'my-cut');
 assert.equal(chooseCut([cut('wrong','elsewhere','unrelated')],current,null,docs),null);
});
test('same titles, other episodes, generated process documents and trash never steal focus',()=>{
 const lib=filmLibrary([...docs,{objectId:'about',purpose:'intent'},{objectId:'repair',purpose:'script'}],['repair']);
 assert.deepEqual(lib.script.map(d=>d.objectId),['other','this']);
 assert.equal(chooseScript(lib.script,{episode:'episode2'}),current);
 assert.equal(chooseScript(lib.script,{objectId:'other'}),other);
 assert.equal(chooseScript(lib.script,{},cut('old','this','photo')),current);
});
test('map shows the active local text only for the same member workspace, object and writing direction',()=>{
 const input={projectId:'film',objectId:'this',branchId:'writing',text:'咔哒。',dirty:true,version:7,baseRevisionId:'wood'};
 assert.equal(manuscript(record,input).text,'咔哒。');
 for(const patch of [{objectId:'other'},{projectId:'elsewhere'},{branchId:'otherWriting'}])
   assert.equal(manuscript(record,{...input,...patch}).text,'再等两秒，才关灯。');
 assert.equal(manuscript(record,{...input,text:''}).text,'');
 assert.equal(manuscript(record).revision.revisionId,'wood');
 assert.equal(manuscript(record).changed,true);
});
test('a handoff may reuse an unchanged script but cannot silently take an older revision, lost reply, or changed source',async()=>{
 const calls=[],client={get:()=>null,uid:()=> 'key',operation:async(key,method,input)=>{calls.push({key,method,input});return {revisionId:'new'};}};
 const route={routeId:'a',projectId:'film'};
 const same=structuredClone(record);same.directions[1].draft.text='木板';
 const read=()=>Promise.resolve(same);
 assert.equal((await screenplaySource(manuscript(same),{client,route,read})).revisionId,'wood');
 assert.equal(calls.length,0);
 await assert.rejects(screenplaySource(manuscript(record),{client,route,read}),/变化/);
 await assert.rejects(screenplaySource(manuscript(record),{client:{...client,get:()=>({input:{commandId:'old'}})},route,read:async()=>record}),/核对/);
 assert.equal(calls.length,0);
 const result=await screenplaySource(manuscript(record),{client,route,read:async()=>record});
 assert.deepEqual(result,{objectId:'this',revisionId:'new'});
 assert.equal(calls.length,1);
 assert.equal(calls[0].method,'retainVersion');
 assert.equal(calls[0].input.expectedDraftVersion,7);
 assert.equal(calls[0].input.branchId,'writing');
 assert.equal(calls[0].input.objectId,'this');
});
test('an idea can initiate a new film without an invented name, and truncation never splits an emoji',()=>{
 assert.equal(projectTitle('   ','  暴雨夜，公交车站。她没有上车。'),'暴雨夜，公交车站');
 assert.equal(projectTitle('灯火','另一句话'),'灯火');
 assert.ok(projectTitle('','🎬'.repeat(60)).isWellFormed());
});

test('a renamed character, location and sound sketch stay on their own pages; older untyped notes remain discoverable',()=>{
 const people={objectId:'person',purpose:'setting',name:'夏青'},scene={objectId:'set',purpose:'setting',name:'理发店'};
 const sound={objectId:'idea',purpose:'reference',name:'打烊时'},legacy={objectId:'notes',purpose:'setting',name:'老照片'};
 const lib=filmLibrary([people,scene,sound,legacy],[],id=>({person:'characters',set:'scenes',idea:'sound'})[id]);
 assert.deepEqual(lib.characters,[people,legacy]);assert.deepEqual(lib.scenes,[scene,legacy]);
 assert.deepEqual(lib.sound,[sound]);assert.equal(lib.story.includes(sound),false);
});

test('the second episode remembers its own shots, never the last shot of another episode',()=>{
 const first=cut('first','other','otherHead'),second=cut('second','this','wood');
 assert.equal(chooseCut([first,second],current,'first',docs)?.id,'second');
 assert.equal(chooseCut([first],current,'first',docs),null);
 assert.equal(chooseCut([first],null,'first',docs)?.id,'first');
 assert.equal(chooseCut([cut('lost','trash','wood')],null,'lost',docs),null);
});

test('the live or recalled shot chooses its own script, even when a different document is first in that episode',async()=>{
 const duplicate={...current,objectId:'same-episode',revisionId:'earlier'};
 const sources=[{key:'one',documentId:other.objectId},{key:'two',documentId:current.objectId}];
 const shots=sources.map(({key})=>({key:'shot-'+key,sourceKey:key,requirements:[],cues:[]}));
 const board={id:'my-board',version:3,sources,draft:{sources,shots,scenes:[],entities:[]}};
 const handoffs=[cut('wrong',duplicate.objectId,'earlier'),{...board,draft:undefined}];
 const client={get:()=>null,invoke:async(method,input)=>{
   if(method==='readStoryRoute')return {documents:[duplicate,other,current]};
   if(method==='readProductionState')return {handoffs};
   if(method==='readProduction'){assert.equal(input.handoffId,board.id);return board;}
   assert.fail(method);
 }};
 const view={position:{projectId:'film',routeId:'a',panel:'overview'},catalog:{episodes:[],project:{name:'夜戏'},actions:[]}};
 for(const live of [true,false]){
   const snapshot={value:live?board:null,handoffId:board.id,shotKey:'shot-two',storedShot:()=> 'shot-two'};
   const f=await readFilm({view,client,production:{filmSnapshot:()=>snapshot},active:()=>true,
     place:{panel:'production',episode:'episode2'}});
   assert.equal(f.script,current);assert.equal(f.focus,shots[1]);
   const browsing=await f.inspectScript(other);
   assert.equal(browsing.script,other);assert.equal(browsing.focus,shots[0]);
 }
 const material={handoffId:board.id,shotId:'id-two'};
 const f=await readFilm({view,client,active:()=>true,place:{panel:'materials',episode:'episode1'},material,
   production:{filmSnapshot:()=>({handoffId:'wrong',shotIdFor:(cut,s)=>'id-'+s.sourceKey})}});
 assert.equal(f.script,current);assert.equal(f.focus,shots[1]);
});
