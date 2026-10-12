import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/CURRENT.md','docs/DECISIONS.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/README.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence').filter(p=>p.endsWith('.mjs'))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root) {
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH,...(process.env.WORKBENCH_CHROME?{WORKBENCH_CHROME:process.env.WORKBENCH_CHROME}:{})},timeout:240000,maxBuffer:32*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const syntax=[...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p1e')].filter(p=>/\.m?js$/.test(p)).map(p=>run(['--check',p]));
const browser=run(['docs/evidence/p1e/browser.mjs',...process.argv.slice(2)]);
const p1d=run(['docs/evidence/p1d/verify.mjs']);
const mutations=[
  {name:'ignore document head conflict',file:'src/drafts.mjs',from:"if(head!==current.baseRevisionId)fail('HEAD_CONFLICT');",to:'',pattern:'collaboration shared authority',also:{file:'src/revisions.mjs',from:"if (current.head !== p.expectedHead) fail('HEAD_CONFLICT', { currentHead:current.head });",to:""}},
  {name:'ignore same-member draft CAS',file:'src/drafts.mjs',from:"if((current?.version??0)!==p.expectedDraftVersion)fail('DRAFT_CONFLICT');",to:'',pattern:'collaboration stale same-member'},
  {name:'return shared draft rather than session member draft',file:'src/drafts.mjs',from:'actors.filter(a=>!actorId||a.actor_id===actorId)',to:'actors',pattern:'collaboration shared authority'},
  {name:'conflict snapshot drops submitted body',file:'src/collaboration.mjs',from:'error.code,text);',to:"error.code,'lost');",pattern:'collaboration stale same-member'},
  {name:'conflict snapshot loses original baseline',file:'src/collaboration.mjs',from:'JSON.stringify(author),base,head,',to:'JSON.stringify(author),head,head,',pattern:'collaboration stale same-member'},
  {name:'allow another client to confirm pending review',file:'src/workspace.mjs',from:'!review||review.access!==access',to:'!review',pattern:'collaboration shared authority'},
  {name:'allow member switching in active browser cookie',file:'src/workspace.mjs',from:"if(identity&&identity.actorId!==next.actorId)fail('SESSION_MEMBER_MISMATCH');",to:'',pattern:'collaboration capabilities'},
  {name:'ignore explicit member action permissions',file:'src/workspace.mjs',from:"if(!e.actions.includes(action))fail('ACTION_NOT_ALLOWED');",to:'',pattern:'collaboration capabilities'},
  {name:'silently drop conflict facts from backup',file:'src/backup.mjs',from:'const output=structuredClone(rows), sessions=new Map();',to:'const output=structuredClone(rows), sessions=new Map(); if(output.edit_conflicts)output.edit_conflicts=[];',pattern:'collaboration shared authority'},
  {name:'migration reassigns historical draft to another member',file:'src/collaboration.mjs',from:"json_extract(author,'$.actorId') FROM legacy_working_drafts;",to:"(SELECT actor_id FROM review_members WHERE actor_id<>json_extract(legacy_working_drafts.author,'$.actorId') LIMIT 1) FROM legacy_working_drafts;",pattern:'collaboration populated v5'},
  {name:'display wrong conflict body to creator',file:'web/workspace.js',from:'text.value=c.text;',to:"text.value='lost';",browser:true}
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p1e-mutation-'));
  try {
    for(const p of [...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p1e').filter(p=>p.endsWith('.mjs'))]) {mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
    const path=join(directory,m.file),original=readFileSync(path,'utf8');if(!original.includes(m.from))throw Error('Missing mutation: '+m.name);
    writeFileSync(path,original.replaceAll(m.from,m.to));
    if(m.also){const ap=join(directory,m.also.file),text=readFileSync(ap,'utf8');if(!text.includes(m.also.from))throw Error('Missing additional mutation');writeFileSync(ap,text.replace(m.also.from,m.also.to));}
    const r=run(m.browser?['docs/evidence/p1e/browser.mjs']:['--test',`--test-name-pattern=${m.pattern}`,'tests/collaboration.test.mjs'],directory);
    mutationResults.push({...m,...r,detected:r.exitCode===1&&/ERR_ASSERTION|AssertionError/.test(r.stdout+r.stderr)});
  } finally {rmSync(directory,{recursive:true,force:true});}
}
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0),assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const passed=process.version==='v22.23.2'&&suite.exitCode===0&&tests>=130&&syntax.every(r=>r.exitCode===0)&&browser.exitCode===0&&JSON.parse(browser.stdout||'{}').passed===true&&p1d.exitCode===0&&JSON.parse(p1d.stdout||'{}').results?.passed===true&&mutationResults.every(m=>m.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P1e small-team independent member sessions, member drafts, immutable conflict recovery, precise review decisions and offline restore',environment:{node:process.version,platform:platform(),arch:arch(),release:release(),dependencies:'No npm dependencies. Installed Chrome (WORKBENCH_CHROME override), Python 3, macOS sandbox-exec.'},sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(m=>m.detected).length},suite,syntax,browser,p1d,mutationResults,
  gates:Object.fromEntries([
    'Three isolated Chrome profiles plus seven-member HTTP test; session-derived authors, spoofing/replay/switch rejection',
    'Concurrent HTTP clients and browsers read the same project service and exact official revision/history/structure',
    'Same baseline simultaneous saves produce one winner and one explicit HEAD_CONFLICT; no linearization of independent edits',
    'Winner remains immutable; loser draft and immutable conflict snapshot survive, copy-and-fork recovery creates no automatic adoption',
    'Draft key includes stable member; stale same-member CAS and initial-base conflicts preserve submitted body',
    'Exact author, UUID, parent and pinned sources remain unchanged by subsequent member writes',
    'Third member historical direction and losing-member recovery preserve other paths, drafts and selections',
    'Third member approves and another adopts exact revision; pending confirmation bound to initiating browser access',
    'Third independent browser joins after first two conflict, reads and creates own direction/revision/review',
    'Zero-Episode short film and serial use same UI/HTTP/Core/schema',
    'Normal tab close and all-browser SIGKILL/host restart recover authors, drafts, conflicts and decisions',
    'OS denies original root and network; compare all tables/blob bytes and official queries; v5 populated migration and old backup',
    'Full current suite, P1d/P1c/P1b/P1a nested acceptance and mutations; P0 combined regression recorded separately'
  ].map((value,i)=>[String(i+1),value])),
  limits:['Synthetic local members/content, real independent Chrome profiles; no natural-person identity proof or long-term human usability acceptance.',
    'Trusted operator privately distributes separate bearer launch credentials. Loopback service only; no remote login or same-OS hostile-process boundary.',
    'Explicit per-project allowed actions are deployment configuration, not fixed roles, unanimous review or a permanent team adoption policy.',
    'Conflict bodies retained until explicit future retention policy; no auto merge, deletion, cross-device offline editing, P2 or external media calls.']},null,2));
process.exitCode=passed?0:1;
