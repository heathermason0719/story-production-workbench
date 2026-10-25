import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {hash} from '../../../src/contracts.mjs';
import {createWritingConfiguration} from '../../../src/writing-configuration.mjs';

const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('fresh output directory required');mkdirSync(out);
mkdirSync('tmp/u2/catalog',{recursive:true});const stagingRoot=mkdtempSync(resolve('tmp/u2/catalog/run-'));
const protectedFiles=['.codex','.codex-alt'].flatMap(dir=>['auth.json','config.toml','installation_id','models_cache.json'].map(file=>join(homedir(),dir,file))).filter(existsSync);
const before=protectedFiles.map(file=>hash(readFileSync(file)));
const report={schema:'u2-catalog/v1',newModelCalls:0,protocolMethods:['initialize','model/list'],sourceSha256:{'src/writing-configuration.mjs':hash(readFileSync('src/writing-configuration.mjs'))}};
try{
  const registry=createWritingConfiguration({stagingRoot});
  report.accounts=await registry.catalog();assert.equal(report.accounts.length,2);
  assert.ok(report.accounts.every(account=>account.available&&account.models.length>0),JSON.stringify(report.accounts));
  assert.notEqual(report.accounts[0].accountHash,report.accounts[1].accountHash);
  for(const account of report.accounts)for(const model of account.models)assert.ok(model.efforts.some(e=>e.value===model.defaultEffort));
  report.ok=true;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};process.exitCode=1;}
report.globalFilesUnchanged=protectedFiles.every((file,index)=>hash(readFileSync(file))===before[index]);
if(!report.globalFilesUnchanged){report.ok=false;process.exitCode=1;}
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});
console.log(JSON.stringify({ok:report.ok,newModelCalls:0,globalFilesUnchanged:report.globalFilesUnchanged,accounts:report.accounts?.map(a=>({id:a.id,available:a.available,cliVersion:a.cliVersion,models:a.models?.length,error:a.error})),error:report.error?.message,out}));
