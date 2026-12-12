import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {randomUUID as uid} from 'node:crypto';
import {readLocation,locationURL} from '../web/navigation-state.js';
import {syntheticPNG} from '../src/image-codec.mjs';
import {useProductionPreview} from '../scripts/production-preview.mjs';
import {productionPreviewFixture,scriptSample} from './production-preview-support.mjs';

test('a generated single-scene handoff uses only pinned media and creates an unadopted, idempotent playable preview',async t=>{
 // Use a short real path; macOS Unix sockets have a short path limit.
 const directory=mkdtempSync('/tmp/yjp-');t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const s=await productionPreviewFixture({directory});t.after(s.close);
 const start={projectId:s.p.projectId,commandId:uid(),title:'不该启动',instruction:'超出一场，不应开始',sources:[{objectId:s.p.targetId,revisionId:s.original.revisionId,start:0,end:Array.from(scriptSample).length}],selection:{model:'unused'},maxCalls:1,expiresAt:Date.now()+60_000};
 await assert.rejects(useProductionPreview('start',start,{directory}),/EXACTLY_ONE_SOURCE_SCENE_REQUIRED/);
 await assert.rejects(useProductionPreview('start',{...start,expiresAt:Date.now()-1},{directory}),/ONE_SCENE_AND_ONE_CURRENT_MODEL_CALL_REQUIRED/);
 assert.equal((await s.call('listProductionGenerations')).length,1);
 const assemble=request=>s.call('assembleProductionPreview',request);
 assert.deepEqual(await assemble({...s.request(),generationId:uid()}),{status:'blocked',phase:'shot-plan',generationStatus:'absent'});
 const empty=await assemble(s.request());assert.equal(empty.phase,'materials');assert.equal(empty.issues.length,3);
 await assert.rejects(assemble(s.request([uid()])),/PREVIEW_MEDIA_OUT_OF_SCOPE/);
 const media=[];for(const i of [0,1,2])media.push((await s.importAsset(i)).revisionId);
 const alternate=(await s.importAsset(0,syntheticPNG(32,32,38))).revisionId;
 const amb=await assemble(s.request([...media,alternate]));assert.deepEqual(amb.issues.map(i=>i.code),['AMBIGUOUS_MATERIAL']);
 const request=s.request(media),result=await assemble(request);assert.equal(result.status,'ready');assert.equal(result.durationTicks,4000000);assert.equal(result.mode,'preview');
 const u=new URL(result.href,s.origin),route=readLocation(u.search,u.pathname);assert.equal(route.playbackMode,'preview');assert.equal(route.revisionId,result.revisionId);assert.equal(locationURL(route),result.href);
 assert.throws(()=>readLocation(u.search,'/av'),/NAV_INVALID_LOCATION/);
 assert.throws(()=>readLocation(u.search+'&mode=preview','/edit'),/NAV_INVALID_LOCATION/);
 assert.throws(()=>readLocation('?project='+s.p.projectId+'&mode=preview','/edit'),/NAV_INVALID_LOCATION/);
 assert.deepEqual(await assemble(request),result);
 const status=await useProductionPreview('status',{projectId:s.p.projectId,generationId:request.generationId},{directory});
 assert.equal(status.plans[0].candidates.length,4);assert.equal(status.plans[0].shots.length,2);
 const cli=await useProductionPreview('assemble',{projectId:s.p.projectId,...request},{directory});
 assert.deepEqual(cli,{...result,localUrl:s.origin+result.href});assert.ok(!cli.localUrl.includes('#'));await assert.rejects(assemble({...request,mediaRevisionIds:[alternate,...media.slice(1)]}),/IDEMPOTENCY_CONFLICT/);
 assert.deepEqual((await s.call('readProduction',s.g.result)).plans[0].review,[]);assert.equal((await s.call('readProduction',s.g.result)).plans[0].state.selection,null);
 const before=await s.call('readDocument',{objectId:s.p.targetId});assert.equal(before.revisions[0].revisionId,s.original.revisionId);
});
