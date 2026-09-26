import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync } from 'node:fs';
import { join } from 'node:path';
import { platform,arch,release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/CURRENT.md','docs/DECISIONS.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/README.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence').filter(p=>p.endsWith('.mjs'))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,timeout=900000){
  console.error('P1f: '+args.join(' '));
  const r=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',env:{PATH:process.env.PATH,...(process.env.WORKBENCH_CHROME?{WORKBENCH_CHROME:process.env.WORKBENCH_CHROME}:{})},timeout,maxBuffer:96*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const syntax=files('docs/evidence/p1f').filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p],30000));
const browser=run(['docs/evidence/p1f/browser.mjs',...process.argv.slice(2)],180000);
const p1e=run(['docs/evidence/p1e/verify.mjs']);
const p0=run(['docs/evidence/p0/verify.mjs']);
const parsed=r=>{try{return JSON.parse(r.stdout);}catch{return {};}};
const p1=parsed(p1e),p0Result=parsed(p0),combined=parsed(browser);
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const passed=process.version==='v22.23.2'&&syntax.every(r=>r.exitCode===0)&&browser.exitCode===0&&combined.passed===true&&combined.scenarios?.length===2&&p1e.exitCode===0&&p1.results?.passed===true&&p0.exitCode===0&&p0Result.results?.passed===true&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P1f combined P1a–P1e workspace acceptance, isolated restore and continued creation; current P0 combined regression',environment:{node:process.version,platform:platform(),arch:arch(),release:release(),dependencies:'No npm dependencies; installed Chrome, Python standard library, macOS sandbox-exec'},sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,combinedScenarios:combined.scenarios?.length??0,currentSuite:p1.results??null,p0:p0Result.results??null},syntax,browser,p1e,p0,
  gates:Object.fromEntries([
    'Zero-Episode real workspace: materials, draft, immutable save, history compare, historical direction, continued revision, explicit approve/adopt and normal close/reopen',
    'Three-Episode serial: ordering, exact script binding, reading-to-edit, direction and adoption-to-reading; unrelated document/revision/draft/selection facts unchanged',
    'Draft writes do not add revisions; saves/directions do not adopt; approval does not adopt; UI and Core targets agree',
    'Two independent Chrome profiles edit same head; winner persists, stale loser gets conflict with recoverable text; manual history fork preserves authors/parents',
    'Third independent profile enters after history, direction, decisions and conflict; creates own direction/revision and approves exact recovered revision',
    'Every reading segment matches precise adopted Document/Revision body; repeated reads produce no persisted facts',
    'Normal tab reopen and three browser process kills preserve acknowledged drafts, history, conflict text, authors and adoption',
    'Authority process SIGKILL then fresh process; complete official query array equal before/after',
    'Both packages restored under OS deny-original-root and deny-all-network; compare all tables, blob bytes and every workspace query',
    'Restored authority launched under deny-original-root/localhost-only policy; real Chrome draft/save/approve/adopt continues exact parent and member; original unchanged',
    'Unmodified P0 combined gate: 100 rounds x40 workers, 20 sidecar rounds, ten full suites, three combined recoveries, all four packages and 30 mutants',
    'Combined conflict, invalid session, author spoof, occupied Episode position and corrupt restore reject false success; original failures retained; nested P1a–P1e gates unchanged',
    'Synthetic engineering acceptance only; UI, long-term human collaboration, adoption governance and remote deployment remain open; no P2 or media'
  ].map((v,i)=>[String(i+1),v])),
  limits:['Synthetic content and local member identities, real isolated Chrome profiles; not human long-term creation evidence.',
    'Restore phase denies all sockets. Continued-work phase permits localhost only, denies original root, and privately provisions fresh sessions; no remote authentication claim.',
    'Only server-confirmed drafts and retained conflict text have the established recovery guarantee; no whole-device power-loss or media closure claim.',
    'Current allowed actions are trusted launcher configuration; final adoption authority, co-signing, roles, sharing/notifications/retention are not frozen.']},null,2));
process.exitCode=passed?0:1;
