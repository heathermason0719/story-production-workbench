// Copy, hash and redact evidence without changing historical originals.
// Explicit local directories only; no credential lookup or remote transport.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdirSync,readdirSync,copyFileSync,realpathSync } from 'node:fs';
import { resolve,join,relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { hash } from '../../../src/contracts.mjs';
const [archiveArg,publicArg]=process.argv.slice(2);if(!archiveArg||!publicArg)throw Error('NEW_PRIVATE_ARCHIVE_AND_PUBLIC_DIRECTORY_REQUIRED');
const root=realpathSync(new URL('../../../',import.meta.url).pathname),source=join(root,'docs/evidence/p4b03'),archive=resolve(archiveArg),pub=resolve(publicArg);
assert.ok(!archive.startsWith(root+'/'));assert.ok(pub.startsWith(source+'/'));mkdirSync(archive,{mode:0o700});
const files=(dir,prefix='')=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>{assert.equal(e.isSymbolicLink(),false);return e.isDirectory()?files(join(dir,e.name),prefix+e.name+'/'):[prefix+e.name];});
const entries=files(source),inventory=Object.fromEntries(entries.map(p=>[p,hash(readFileSync(join(source,p)))]));
for(const p of entries){const to=join(archive,p);mkdirSync(resolve(to,'..'),{recursive:true,mode:0o700});copyFileSync(join(source,p),to,1);assert.equal(hash(readFileSync(to)),inventory[p]);}
// Original reports remain byte-for-byte in both local history and archive.
// New derivative paths contain explicit original hashes and path redactions.
mkdirSync(pub,{mode:0o755});const derivatives=[];
for(const p of entries){if(!/\.(json|log)$/.test(p)||/(^|\/)(backup|work|restored-[^/]+)\//.test(p)||p.endsWith('restore-expected.json'))continue;
 const raw=readFileSync(join(source,p),'utf8');if(!raw.includes('/Users/'))continue;
 const redact=v=>typeof v==='string'?v.replace(/\/Users\/[^\s"'<>]+/g,'<private-local-path>'):Array.isArray(v)?v.map(redact):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,redact(x)])):v;
 const redacted=redact(p.endsWith('.json')?JSON.parse(raw):raw);
 const destination=p+'.redacted.json',value={originalFile:p,originalSha256:inventory[p],redactions:['Absolute user-directory paths; historical original preserved in private archive'],historicalRecord:redacted};
 mkdirSync(resolve(join(pub,destination),'..'),{recursive:true});writeFileSync(join(pub,destination),JSON.stringify(value,null,2)+'\n',{flag:'wx'});derivatives.push({original:p,originalSha256:inventory[p],publicFile:relative(root,join(pub,destination))});
}
assert.ok(entries.every(p=>hash(readFileSync(join(source,p)))===inventory[p]));
// Ensure Git's prospective file set excludes payloads, base64 bundles and raw
// host-path reports. Never stage, commit, delete or move historical evidence.
const git=spawnSync('git',['ls-files','--cached','--others','--exclude-standard','docs/evidence/p4b03'],{cwd:root,encoding:'utf8'});assert.equal(git.status,0);
const prospective=git.stdout.trim().split('\n').filter(Boolean),unsafe=[];
for(const p of prospective){const b=readFileSync(join(root,p)),s=b.toString('utf8');if(/\.(mp4|wav|sqlite)$/.test(p)||/(^|\/)(backup|work|restored-[^/]+|blobs)\//.test(p)||p.endsWith('restore-expected.json')||s.includes('/Users/')||/(?:OSSAccessKeyId|Signature|X-Amz-Signature)=/.test(s)||(/\.(json|log)$/.test(p)&&/"base64"\s*:/.test(s)))unsafe.push(p);}
// The sealing script itself contains a literal path detector, not a private path.
const unsafeActual=unsafe.filter(p=>!p.endsWith('/seal.mjs'));
const report={archiveVerified:true,sourceUnchanged:true,archivedFileCount:entries.length,fileSha256:inventory,derivatives,gitPayloadBoundaryPassed:unsafeActual.length===0,unsafeProspectiveFiles:unsafeActual,archiveLocation:'explicit private host directory, intentionally omitted',noOriginalDeleted:true,noGitMutation:true};
writeFileSync(join(pub,'manifest.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});writeFileSync(join(archive,'seal-manifest.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({archiveVerified:true,files:entries.length,derivatives:derivatives.length,gitPayloadBoundaryPassed:report.gitPayloadBoundaryPassed}));assert.equal(report.gitPayloadBoundaryPassed,true);
