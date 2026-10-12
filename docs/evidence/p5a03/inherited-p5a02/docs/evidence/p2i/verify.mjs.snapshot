import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {platform,arch,release} from 'node:os';
const root=new URL('../../../',import.meta.url).pathname;
const directory=resolve(process.argv[2]??'');
if(!process.argv[2]||process.argv[2].startsWith('--'))throw Error('Supply a new result directory; --resume reuses only exact-source completed commands.');
const resume=process.argv.includes('--resume'),localOnly=process.argv.includes('--local');
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/DECISIONS.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence').filter(p=>p.endsWith('.mjs'))].sort();
const sourceSha256=Object.fromEntries(targets.map(p=>[p,digest(join(root,p))]));
const identity={scope:'P2i engineering closure; P2h deferred',sourceSha256,environment:{node:process.version,platform:platform(),arch:arch(),release:release()}};
const save=(name,data)=>writeFileSync(join(directory,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
if(resume){const prior=JSON.parse(readFileSync(join(directory,'target.json')));assert.deepEqual(prior.sourceSha256,sourceSha256,'Resume requires unchanged implementation, contracts, tests and gates');assert.deepEqual(prior.environment,identity.environment);}
else{mkdirSync(directory);save('target.json',identity);}
const entries=[['combination',['docs/evidence/p2i/demo.mjs']],['adversarial',['docs/evidence/p2i/adversarial.mjs']],['p1f',['docs/evidence/p1f/verify.mjs']],['p2g',['docs/evidence/p2g/verify.mjs']],['p2f',['docs/evidence/p2f/verify.mjs','--real-candidate','docs/evidence/p2i/real-candidate.json','--real-cancel','docs/evidence/p2i/real-cancel.json']]];
const records={};
for(const [name,args] of entries){
 if(localOnly&&name==='p2f')continue;
 const metaPath=join(directory,name+'-command.json'),outputPath=join(directory,name+'.json');
 if(resume&&existsSync(metaPath)){const r=JSON.parse(readFileSync(metaPath));assert.equal(digest(outputPath),r.outputSha256);assert.deepEqual(r.command,['node',...args]);records[name]=r;continue;}
 console.error('P2i: '+args.join(' '));const startedAt=new Date().toISOString(),start=Date.now();
 const r=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',env:{PATH:process.env.PATH},timeout:1800000,maxBuffer:256*1024*1024});
 writeFileSync(outputPath,r.stdout??'',{flag:'wx'});writeFileSync(join(directory,name+'.stderr'),r.stderr??'',{flag:'wx'});
 let parsed;try{parsed=JSON.parse(r.stdout);}catch{}
 const record={command:['node',...args],startedAt,elapsedMs:Date.now()-start,exitCode:r.status,error:r.error?.message??null,outputSha256:digest(outputPath),passed:r.status===0&&(parsed?.passed===true||parsed?.results?.passed===true)};
 save(name+'-command.json',record);records[name]=record;
}
const parsed=name=>records[name]?JSON.parse(readFileSync(join(directory,name+'.json'))):null;
const combo=parsed('combination'),adversarial=parsed('adversarial'),p2f=parsed('p2f');
const unchanged=targets.every(p=>digest(join(root,p))===sourceSha256[p]);
const gates={
 'P2i-01':{passed:!!records.combination?.passed&&!!records.p2g?.passed,evidence:['combination.json','p2g.json'],scope:'Zero Episode and local serial: immutable input, two iterations, takeover/narrow, accurate redelegation, independent review/adoption, browser/authority loss and offline continuation'},
 'P2i-02':{passed:!!records.p1f?.passed&&!!records.p2g?.passed&&!!records.p2f?.passed,evidence:['p1f.json (includes P1a-e and original P0)','p2f.json (includes P2a, P2c and P2b)','p2g.json']},
 'P2i-03':{passed:!!records.adversarial?.passed&&adversarial?.mutantsDetected===8&&!!records.combination?.passed&&!!records.p2f?.passed,evidence:['adversarial.json','combination.json','p2f.json'],restoredTables:combo?.scenarios?.map(s=>({serial:s.serial,tables:s.tableCount,blobs:s.blobCount}))},
 'P2i-04':{passed:unchanged&&!!records.p2f?.passed&&!!p2f?.real?.candidate?.passed&&!!p2f?.real?.cancel?.passed,evidence:['target.json','*-command.json','p2f.json.real'],p2h:'deferred; real creator gates remain unclosed',productConclusion:'No complete P2, real creative quality, final UI/autonomy/governance, 60-episode production or AC15 claim'}
};
const report={...identity,targetUnchangedDuringRun:unchanged,records,gates,passed:unchanged&&Object.values(gates).every(g=>g.passed),p2h:'deferred',localOnly,limits:['All creation/workspace scenarios use synthetic material. Actual CLI evidence is separate and requires explicit authorization.','No P3/P4 implementation, media, migration or Git history change.','Original P0 heavy gates execute through P1f once; P2a/b/c through P2f once. Nested historical gate contents are not skipped.']};
save(localOnly?'local-summary.json':'summary.json',report);console.log(JSON.stringify(report,null,2));process.exitCode=localOnly?(Object.values(records).every(r=>r.passed)&&unchanged?0:1):(report.passed?0:1);
