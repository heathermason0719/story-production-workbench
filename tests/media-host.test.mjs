import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readdirSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {startWriterHost} from '../src/writer-host.mjs';
import {createMediaRuntime} from '../src/media-runtime.mjs';
import {client} from './collaboration-fixture.mjs';
import {newId} from '../src/core.mjs';

test('original native media entry stays unavailable without opt-in and does not start legacy synthetic providers or inspect credentials',async t=>{
 const parent=resolve('tmp/u2/p4-media');mkdirSync(parent,{recursive:true});const directory=mkdtempSync(join(parent,'h-'));let reads=0;
 const mediaRuntime=createMediaRuntime({image:{getApiKey:()=>{reads++;throw Error('credential read during mount');}}});
 const host=await startWriterHost({directory,mediaRuntime});t.after(async()=>{await host.close();rmSync(directory,{recursive:true,force:true});});
 const c=await client(host.host.url),call=(method,input={})=>c.call('v1',{version:'workbench/writing/v1',method,input});
 const created=await call('createProject',{commandId:newId(),name:'本机媒体入口合成作品',format:'short',episodeName:null,idea:'合成界面检查',targetName:'剧本',purpose:'script'});assert.equal(created.ok,true);
 const projectId=created.result.projectId,state=await call('readMediaState',{projectId}),configuration=await call('readMediaConfiguration',{projectId});
 assert.equal(state.ok,true);assert.equal(configuration.ok,true);assert.deepEqual(state.result.operations,[]);assert.ok(configuration.result.profiles.every(p=>!p.available));
 assert.equal(reads,0);assert.ok(!readdirSync(host.root).some(name=>name.startsWith('.synthetic-')));
 const old=await c.call('image-state',{projectId});assert.equal(old.error.code,'MEDIA_RUNTIME_NOT_CONFIGURED');assert.equal(reads,0);
});
