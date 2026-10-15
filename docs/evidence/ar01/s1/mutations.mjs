import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,cpSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {hash} from '../../../../src/contracts.mjs';
const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('Fresh result directory required');mkdirSync(out);mkdirSync('tmp/ar01',{recursive:true});
const tests=['tests/workspace-provisioning.test.mjs','tests/workspace-application.test.mjs','tests/controlled-creator.test.mjs'];
const changes=[
 {name:'member-action',file:'src/workspace-application.mjs',before:"if(!e.actions.includes(action))fail('ACTION_NOT_ALLOWED');",after:'/* synthetic missing permission guard */',test:tests[0],oracle:'operator empty-library path'},
 {name:'human-context',file:'src/workspace-application.mjs',before:'if(!review||review.context!==context)',after:'if(!review)',test:tests[1],oracle:'v1 contract: drafts, immutable versions'},
 {name:'candidate-result-action',file:'src/controlled-creator.mjs',before:"core.authorizeAgentTool(binding,policy,raw.tool==='status'?'readContext':'candidateResult');",after:'/* synthetic missing result permission guard */',test:tests[2],oracle:'managed result query requires its own action'}
];
const results=[];const baseline=spawnSync(process.execPath,['--test','--test-reporter=tap',...tests],{encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});writeFileSync(join(out,'baseline.txt'),baseline.stdout+baseline.stderr,{flag:'wx'});assert.equal(baseline.status,0,baseline.stderr+baseline.stdout);
for(const c of changes){const directory=mkdtempSync(resolve('tmp/ar01/mutant-'));for(const p of ['src','web','tests','package.json'])cpSync(p,join(directory,p),{recursive:true});const original=readFileSync(c.file,'utf8');assert.equal(original.split(c.before).length,2);writeFileSync(join(directory,c.file),original.replace(c.before,c.after));
 const run=spawnSync(process.execPath,['--test','--test-reporter=tap',c.test],{cwd:directory,encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});writeFileSync(join(out,c.name+'.txt'),run.stdout+run.stderr,{flag:'wx'});const detected=run.status!==0&&run.stdout.split('\n').some(line=>line.startsWith('not ok')&&line.includes(c.oracle));assert.equal(detected,true,run.stdout+run.stderr);results.push({name:c.name,file:c.file,sourceHash:hash(original),test:c.test,expectedFailure:c.oracle,exitCode:run.status,detected});}
writeFileSync(join(out,'results.json'),JSON.stringify({ok:true,baselineExitCode:baseline.status,results,productionSourceUnchanged:changes.every(c=>hash(readFileSync(c.file))===results.find(r=>r.name===c.name).sourceHash)},null,2),{flag:'wx'});console.log(JSON.stringify({ok:true,detected:results.length}));
