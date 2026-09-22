// Runs only audited pure upstream functions; imported URL/category helpers are inert.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';
const root=process.argv[2];
const sharedPath='web/src/pages/projects/detail/workflow-shared.tsx';
const voicePath='web/src/pages/projects/detail/workflow-shot-references.ts';
const shared=fs.readFileSync(path.join(root,sharedPath),'utf8');
const voice=fs.readFileSync(path.join(root,voicePath),'utf8');
const fn=shared.match(/export function currentArtifact\([^]*?\n\}/)?.[0];
assert.ok(fn);
const context=vm.createContext({
 resourceFileUrl:id=>'synthetic://'+id,
 resourceStorageKey:id=>'synthetic:'+id,
 resourceIdFromStorageKey:key=>key.replace('synthetic:',''),
 normalizeAssetCategory:v=>v,assetCategoryLabel:v=>v,
});
function run(source){vm.runInContext(stripTypeScriptTypes(source,{mode:'strip'}).replace(/^import[^\n]*\n/gm,'').replace(/\bexport /g,''),context,{timeout:1000});}
run(fn);run(voice);
const artifact={shotId:'s',type:'video',version:2,id:'take-2',selected:false,status:'stale'};
assert.equal(context.currentArtifact({shotArtifacts:[artifact]},'s','video').id,'take-2');
const asset={id:'hero',title:'Synthetic Hero',category:'character',primaryVersionId:'look-2',character:{versionId:'look-2',definition:{},representations:[],voice:{profile:{sampleResourceId:'voice-2',timbre:'new'},instructions:'new direction'}}};
const detail={assets:[asset],shotReferences:[{shotId:'s',assetVersionId:'look-1',status:'linked',asset,referencedVersion:{id:'look-1',representations:[{resourceId:'picture-1',role:'primary',mediaType:'image/png'}]}}]};
const x=context.buildShotAssetReferenceContext(detail,'s');
assert.equal(x.resolvedCharacterVersions[0].versionId,'look-1');
assert.equal(x.referenceImages[0].url,'synthetic://picture-1');
assert.equal(x.referenceAudios[0].url,'synthetic://voice-2');
assert.equal(x.assetReferences[0].voiceDescription,'new；new direction');
asset.character.voice={profile:{sampleResourceId:'voice-3',timbre:'third'},instructions:'third direction'};
const y=context.buildShotAssetReferenceContext(detail,'s');
assert.equal(y.resolvedCharacterVersions[0].versionId,'look-1');
assert.equal(y.referenceImages[0].url,'synthetic://picture-1');
assert.equal(y.referenceAudios[0].url,'synthetic://voice-3');
console.log(JSON.stringify({route:'B',node:process.version,source_files:[sharedPath,voicePath].map(p=>({path:p,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex')})),observations:[{id:'B3-ui',currentArtifact_without_selected:'returns newest artifact, even stale',meaning:'preview helper, not proof of final adoption; do not equate current preview with adopted decision'},{id:'B2-voice',referenced_visual_version:'look-1',picture:'picture-1',audio_before:'voice-2',audio_after:'voice-3',meaning:'current character-card voice is used while visual historical binding stays fixed; exact voice/source snapshot needs adaptation'}],limitations:['isolated pure functions with inert URL helpers','no browser or React runtime','no full application/provider validation']},null,2));
