import test from 'node:test';
import assert from 'node:assert/strict';
import {ux02bFixture} from './ux02b-fixture.mjs';
import {createMaterialReader} from '../src/material-reader.mjs';
import {assembleMaterialSources,productionMaterialSources} from '../src/material-sources.mjs';
import {workspaceMaterials} from '../src/workspace-materials.mjs';
import {browseAV} from '../src/workspace-av-browse.mjs';
import {workspaceNavigation} from '../src/workspace-navigation.mjs';

test('one semantic reader keeps exact use, human adoption and unreadable bytes independent',async t=>{
 const s=await ux02bFixture(t),w=s.short,e={projectId:w.projectId,branchId:w.branch,actions:[]},reader=createMaterialReader(s.core);
 const req=w.body.requirements.find(r=>r.medium==='image'),scope={planId:w.current.objectId,planRevisionId:w.current.revisionId,requirement:req};
 const view=reader.requirement(e,scope),candidate=view.candidates.find(c=>c.revisionId===w.generatedImage.revisionId);
 assert.equal(candidate.source,'generated');assert.equal(candidate.medium,'image');assert.equal(candidate.review,'approved');assert.equal(candidate.adopted,false);assert.equal(candidate.exactPlan,true);assert.equal(candidate.taskSelection.status,'supported');assert.deepEqual(candidate.taskSelection.uses,[]);assert.equal(candidate.readable,true);
 assert.ok(view.candidates.some(c=>!c.exactPlan&&c.revisionId===w.image.revisionId));
 const api=workspaceMaterials(s.core).api('/api/material-state',{projectId:w.projectId,planId:scope.planId,planRevisionId:scope.planRevisionId,requirementId:req.requirementId},e);
 assert.deepEqual(api.candidates.map(c=>[c.objectId,c.revisionId,c.readable,c.review,c.adopted]),view.candidates.map(c=>[c.objectId,c.revisionId,c.readable,c.review,c.adopted]));
});

test('finite assembly rejects missing, duplicate and unknown domain strategies instead of empty media',()=>{
 const sources=productionMaterialSources();assert.throws(()=>assembleMaterialSources(sources.slice(1)),{code:'MATERIAL_SOURCE_MISSING'});
 assert.throws(()=>assembleMaterialSources([...sources,sources[0]]),{code:'MATERIAL_SOURCE_DUPLICATE'});
 assert.throws(()=>assembleMaterialSources([{id:'unsupported'}],{required:['unsupported']}),{code:'INVALID_MATERIAL_SOURCE'});
});

test('a domain plus trusted assembly adds a source to comparison, AV, navigation and EditPlan without page rules',async t=>{
 const {DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path'),{bindStore,writeBytes}=await import('../src/content-store.mjs'),{syntheticPNG}=await import('../src/image-codec.mjs'),{canonical,newId}=await import('../src/contracts.mjs'),{queryEdit}=await import('../src/edit-plan.mjs'),{isolatedContactSource,isolatedContactGuards}=await import('./synthetic-material-source.mjs');
 const s=await ux02bFixture(t),w=s.short,port=isolatedContactSource(),sources=assembleMaterialSources([...productionMaterialSources(),port],{required:[...productionMaterialSources().map(p=>p.id),port.id]});
 const req=w.body.requirements.find(r=>r.medium==='image'),registered=s.core.query({projectId:w.projectId,type:'localImageTargets',branchId:w.branch}).find(r=>r.basis.planRevisionId===w.current.revisionId&&r.basis.requirement.requirementId===req.requirementId),basis={...registered.basis,schema:'isolated-contact-basis/v1'};
 const object=s.core.execute(w.command('createDocument',{name:'隔离新增来源',purpose:'reference',episodeId:null})),db=new DatabaseSync(join(s.root,w.projectId,'metadata.sqlite'));bindStore(db,join(s.root,w.projectId,'blobs'));const bytes=syntheticPNG(24,24,17),contentHash=writeBytes(db,bytes),manifest={schema:'isolated-contact-image/v1',receiptId:newId(),contentHash,...inspectPNGForTest(bytes)};
 const revision=s.core.executeHumanRevision(w.command('createRevision',{objectId:object.objectId,branchId:w.branch,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:canonical(manifest)},inputs:[]}),w.session),target={objectId:object.objectId,basis,state:s.core.query({projectId:w.projectId,type:'branchObject',branchId:w.branch,objectId:object.objectId}),candidates:[{revisionId:revision.revisionId,manifest}]};
 db.exec('CREATE TABLE isolated_image_targets(object_id TEXT PRIMARY KEY,basis TEXT); CREATE TABLE isolated_image_receipts(object_id TEXT,revision_id TEXT,content_hash TEXT,manifest TEXT)');db.prepare('INSERT INTO isolated_image_targets VALUES (?,?)').run(object.objectId,canonical(basis));db.prepare('INSERT INTO isolated_image_receipts VALUES (?,?,?,?)').run(object.objectId,revision.revisionId,contentHash,canonical(manifest));
 t.after(()=>db.close());
 const isolatedCore={query(q){if(q.type==='isolatedImageTargets')return q.branchId===w.branch?[target]:[];if(q.type==='isolatedImageBytes'){assert.equal(q.objectId,object.objectId);assert.equal(q.revisionId,revision.revisionId);return {manifest,base64:bytes.toString('base64')};}return s.core.query(q);},queryForMember:(...args)=>s.core.queryForMember(...args)};
 assert.throws(()=>port.inspect({basis,manifest},syntheticPNG(24,24,18)),{code:'MEDIA_CONTENT_MISMATCH'});
 const reader=createMaterialReader(isolatedCore,{sources}),e={projectId:w.projectId,branchId:w.branch,actorId:s.members[0].actorId,members:s.members,session:w.session,actions:[]},p={projectId:w.projectId,planId:w.current.objectId,planRevisionId:w.current.revisionId,requirementId:req.requirementId},api=workspaceMaterials(isolatedCore,{reader});
 const c=api.api('/api/material-state',p,e).candidates.find(c=>c.revisionId===revision.revisionId);assert.equal(c.path,'/images');assert.equal(c.source,'local');assert.equal(c.readable,true);assert.equal(c.adopted,false);assert.equal(c.taskSelection.status,'unsupported');assert.equal(api.api('/api/material-bytes',{...p,objectId:object.objectId,revisionId:revision.revisionId},e).base64,bytes.toString('base64'));
 assert.ok(browseAV(isolatedCore,{projectId:w.projectId,objectId:w.current.objectId,revisionId:w.current.revisionId},e,{reader}).requirements.find(r=>r.requirementId===req.requirementId).materials.some(m=>m.revisionId===revision.revisionId));
 const nav=workspaceNavigation(isolatedCore,{reader}).api('/api/navigation',{projectId:w.projectId,objectId:object.objectId,path:'/materials'},e);assert.equal(nav.target.type,'image');assert.equal(nav.target.materialLocation.requirementId,req.requirementId);
 const catalog=queryEdit(db,{projectId:w.projectId,type:'editMaterials',branchId:w.branch,planId:w.current.objectId,planRevisionId:w.current.revisionId},{sources});assert.ok(catalog.some(m=>m.revisionId===revision.revisionId&&m.readable&&m.kind==='still'));
 assert.throws(()=>assembleMaterialSources(productionMaterialSources(),{required:[...productionMaterialSources().map(p=>p.id),port.id]}),{code:'MATERIAL_SOURCE_MISSING'});
 const {assembleRevisionGuards,productionRevisionPorts}=await import('../src/revision-guards.mjs'),guardPorts=[...productionRevisionPorts(),isolatedContactGuards()],guards=assembleRevisionGuards(guardPorts,{required:guardPorts.map(p=>p.id)});assert.throws(()=>guards.revision(db,{objectId:object.objectId,content:{schema:'text/v1',text:'不能用普通文字绕过新类型接收'},inputs:[]}),{code:'ISOLATED_IMAGE_RECEIPT_REQUIRED'});guards.review(db,{objectId:object.objectId,revisionId:revision.revisionId,branchId:w.branch});assert.throws(()=>assembleRevisionGuards(productionRevisionPorts(),{required:guardPorts.map(p=>p.id)}),{code:'REVISION_GUARD_MISSING'});
});
function inspectPNGForTest(bytes){return {mimeType:'image/png',byteLength:bytes.length,width:24,height:24};}

test('generated-media finite dispatch refuses missing ownership guards and ambiguous registrations',async()=>{
 const {assembleMediaDispatch,productionMediaDispatch}=await import('../src/media-dispatch.mjs');
 assert.throws(()=>assembleMediaDispatch([]),{code:'MEDIA_PORT_MISSING'});
 assert.throws(()=>assembleMediaDispatch([{id:'image'}]),{code:'INVALID_MEDIA_PORT'});
 const stub={id:'isolated',owns:()=>true,binding:()=>{},submission:()=>null,receive:()=>{},revision:()=>{},review:()=>{}};
 assert.throws(()=>assembleMediaDispatch([stub,{...stub,id:'other'}],{required:['isolated','other']}).revision({}, {objectId:'synthetic'}),{code:'MEDIA_TARGET_AMBIGUOUS'});
 assert.throws(()=>assembleMediaDispatch([stub,stub],{required:['isolated']}),{code:'MEDIA_PORT_DUPLICATE'});
 assert.throws(()=>productionMediaDispatch().receive({prepare:()=>({get:()=>null})},{},{mediaBytes:Buffer.from('unknown')},{binding:{documentId:'unknown'}}),{code:'MEDIA_TARGET_REQUIRED'});
});

 test('typed revision assembly refuses omitted or duplicate guards before ordinary text can bypass them',async()=>{const {assembleRevisionGuards,productionRevisionPorts}=await import('../src/revision-guards.mjs');const ports=productionRevisionPorts();assert.throws(()=>assembleRevisionGuards(ports.slice(1)),{code:'REVISION_GUARD_MISSING'});assert.throws(()=>assembleRevisionGuards([...ports,ports[0]]),{code:'REVISION_GUARD_DUPLICATE'});assert.throws(()=>assembleRevisionGuards([{id:'only',revision:()=>{}}],{required:['only']}),{code:'INVALID_REVISION_GUARD'});});

test('material interpretation preserves a valid historical manifest with noncanonical JSON spacing',async()=>{const {materialSourcePort}=await import('../src/material-source.mjs');const manifest={schema:'isolated-history/v1',contentHash:'1'.repeat(64)},port=materialSourcePort({id:'history',source:'local',schemas:['isolated-history/v1'],tables:[],targets:'unused',receipts:'unused',receiptMode:'revision',medium:'image',list:()=>[],read:()=>{},inspect:()=>({})}),candidate={revisionId:'known',manifest},target={basis:{},target:{candidates:[candidate]}},revision={revisionId:'known',content:{schema:'text/v1',text:JSON.stringify(manifest,null,2)}};assert.deepEqual(port.manifest(target,candidate,revision),manifest);assert.throws(()=>port.manifest(target,candidate,{...revision,content:{schema:'text/v1',text:JSON.stringify({...manifest,contentHash:'2'.repeat(64)})}}),{code:'EDIT_MEDIA_RECEIPT_REQUIRED'});});

test('typed review input assembly preserves generic fallback and refuses competing or malformed owners',async()=>{
 const {assembleRevisionGuards}=await import('../src/revision-guards.mjs'),port={id:'one',revision:()=>{},review:()=>{},reviewInputs:()=>null};
 assert.equal(assembleRevisionGuards([port],{required:['one']}).reviewInputs({},{}),null);
 const issue={objectId:'source',revisionId:'exact',reason:'MEDIA_INPUT_REJECTED'},owner={...port,reviewInputs:()=>[issue]};assert.deepEqual(assembleRevisionGuards([owner],{required:['one']}).reviewInputs({},{}),[issue]);
 assert.throws(()=>assembleRevisionGuards([owner,{...owner,id:'two'}],{required:['one','two']}).reviewInputs({},{}),{code:'REVISION_GUARD_AMBIGUOUS'});
 assert.throws(()=>assembleRevisionGuards([{...port,reviewInputs:true}],{required:['one']}),{code:'INVALID_REVISION_GUARD'});
});

test('unsupported material medium fails before a consumer can receive an empty route or a text fallback',async()=>{const {materialSourcePort}=await import('../src/material-source.mjs');const port=materialSourcePort({id:'unknown-medium',source:'local',schemas:['unknown-medium/v1'],tables:[],targets:'unused',receipts:'unused',receiptMode:'revision',medium:'unsupported',list:()=>[{objectId:'target',basis:{projectId:'project',branchId:'branch'}}],read:()=>{},inspect:()=>({})}),sources=assembleMaterialSources([port],{required:[port.id]});assert.throws(()=>createMaterialReader({query:()=>{throw Error('no query expected');}},{sources}).registrations({projectId:'project',branchId:'branch'}),{code:'MATERIAL_MEDIUM_UNSUPPORTED'});});

test('typed local receipt guard also rejects an Agent conflict candidate, without recording a plausible media conflict',async t=>{const {localFixture,localPNG}=await import('./local-images-fixture.mjs'),{request,material}=await import('./context-fixture.mjs'),{hash,canonical,newId}=await import('../src/contracts.mjs'),{DatabaseSync}=await import('node:sqlite'),{join}=await import('node:path');const s=await localFixture(t),a=s.receive(localPNG(1)),p=request(s,[material(s,a,'exploration')]),snapshot=s.core.execute(s.command('createContextSnapshot',p)),binding={projectId:s.projectId,branchId:s.branch,documentId:a.objectId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:a.revisionId,toolId:'synthetic-writing-on-media',allowedTools:['readContext','submitCandidate','candidateResult']},basis={schema:'synthetic-control/v1',synthetic:true,fixtureId:'r2-local-typed-conflict',revision:'1',scope:binding,historicalDelegationHash:hash(canonical(p.delegation))},tools=s.core.agentTools(binding,()=>basis);s.receive(localPNG(2),s.localCommand(localPNG(2),a.objectId,a.revisionId));assert.throws(()=>tools.call({tool:'submitCandidate',arguments:{requestId:newId(),output:{schema:'text/v1',text:'不能把普通文字保存成看似合法的媒体冲突'},sources:p.materials.map(m=>m.reference)}}),{code:'LOCAL_IMAGE_RECEIPT_REQUIRED'});const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));assert.equal(db.prepare('SELECT count(*) n FROM agent_candidates WHERE object_id=?').get(a.objectId).n,0);db.close();});
