import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {homedir} from 'node:os';
import {hash} from '../../../../src/contracts.mjs';
import {createWritingConfiguration,discoverWritingModels} from '../../../../src/writing-configuration.mjs';
const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('fresh result directory required');mkdirSync(out);
mkdirSync('tmp/ar01',{recursive:true});const stagingRoot=mkdtempSync(resolve('tmp/ar01/catalog-'));
const protectedFiles=['.codex','.codex-alt'].flatMap(d=>['auth.json','config.toml','installation_id','models_cache.json'].map(f=>join(homedir(),d,f))).filter(existsSync);
const before=protectedFiles.map(f=>hash(readFileSync(f))),report={schema:'writing-catalog/v1',modelCalls:0,network:!process.argv.includes('--offline')};
try{
 const runtime=createWritingConfiguration({stagingRoot,discover:args=>discoverWritingModels({...args,network:report.network})});
 const accounts=await runtime.catalog();assert.equal(accounts.length,2);assert.ok(accounts.every(a=>a.available),JSON.stringify(accounts));
 for(const a of accounts){
  const cache=JSON.parse(readFileSync(join(homedir(),a.id==='main'?'.codex':'.codex-alt','models_cache.json')));
  const expected=cache.models.filter(m=>m.visibility==='list'&&(!m.input_modalities||m.input_modalities.includes('text')));
  assert.deepEqual(a.models.map(m=>m.model).sort(),expected.map(m=>m.slug).sort());
  for(const m of a.models){const source=expected.find(x=>x.slug===m.model);assert.deepEqual(m.efforts.map(e=>e.value),source.supported_reasoning_levels.map(e=>e.effort));assert.equal(m.defaultEffort,source.default_reasoning_level);}
 }
 assert.equal(accounts.find(a=>a.id==='alt').models.length,7);
 report.accounts=accounts;report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};process.exitCode=1;}
report.globalFilesUnchanged=protectedFiles.every((f,i)=>hash(readFileSync(f))===before[i]);assert.equal(report.globalFilesUnchanged,true);
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report));
