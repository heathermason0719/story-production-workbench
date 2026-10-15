import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve as absolute } from 'node:path';
import { canonical, fail, hash, keys, name } from './contracts.mjs';
import { codexSandboxProfile } from './codex-executor.mjs';

export function writingAccount(codexHome=join(homedir(),'.codex')) {
  const auth=JSON.parse(readFileSync(join(codexHome,'auth.json'),'utf8'));
  if(auth.auth_mode!=='chatgpt'||!auth.tokens?.account_id)fail('WRITING_CHATGPT_ACCOUNT_REQUIRED');
  return {method:'chatgpt',accountHash:hash(auth.tokens.account_id)};
}
export function isolatedCodexHome(workdir,codexHome) {
  const home=join(workdir,'codex-home');mkdirSync(home,{mode:0o700});
  // Reference the existing credentials. Neither discovery nor inference may
  // update them; the OS profile only permits reading the resolved auth file.
  for(const file of ['auth.json','installation_id'])symlinkSync(realpathSync(join(codexHome,file)),join(home,file));
  if(existsSync(join(codexHome,'models_cache.json')))copyFileSync(join(codexHome,'models_cache.json'),join(home,'models_cache.json'));
  return home;
}
export function writingExecutables(codexHome) {
  const base=join(codexHome,'packages/app-server-daemon'),releases=join(base,'releases');
  const paths=[join(base,'current/bin/codex')];
  if(existsSync(releases))paths.push(...readdirSync(releases).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})).map(r=>join(releases,r,'bin/codex')));
  return [...new Set(paths.filter(existsSync).map(p=>realpathSync(p)))];
}
export function probeWritingCli(executable,workdir) {
  const opts={encoding:'utf8',timeout:10000,maxBuffer:1048576,cwd:workdir,env:{PATH:'/usr/bin:/bin',HOME:homedir(),CODEX_HOME:workdir,TMPDIR:workdir}};
  const v=spawnSync(executable,['--version'],opts),help=spawnSync(executable,['exec','--help'],opts),top=spawnSync(executable,['--help'],opts),features=spawnSync(executable,['features','list'],opts);
  const version=v.stdout?.trim().match(/^codex-cli ([0-9.]+)$/)?.[1];
  if(!version||[v,help,top,features].some(r=>r.status!==0))fail('CODEX_PROBE_FAILED');
  if(['--ephemeral','--ignore-user-config','--ignore-rules','--sandbox','--model','--skip-git-repo-check'].some(f=>!help.stdout.includes(f))||!top.stdout.includes('--no-daemon'))fail('UNSUPPORTED_CODEX_CAPABILITY');
  const available=new Set(features.stdout.split('\n').map(l=>l.trim().split(/\s+/)[0]));
  if(!available.has('code_mode_host')||!available.has('skip_host_skill_discovery'))fail('UNSUPPORTED_CODEX_CAPABILITY');
  const codeModeHost=realpathSync(join(dirname(executable),'codex-code-mode-host'));
  return {executable,version,executableHash:hash(readFileSync(executable)),codeModeHostHash:hash(readFileSync(codeModeHost)),features:[...available]};
}

// Only these protocol calls are sent. No thread/turn, login, config write, or
// tool execution is exposed. All mutable CLI state stays in the private stage.
const catalogError=code=>Object.assign(new Error(code),{code});
export async function discoverWritingModels({probe,codexHome,stagingRoot,network=true}) {
  const workdir=realpathSync(mkdtempSync(join(stagingRoot,'catalog-')));mkdirSync(join(workdir,'tmp'));
  const home=isolatedCodexHome(workdir,codexHome),profilePath=join(workdir,'discovery.sb');
  let profile=codexSandboxProfile({executable:probe.executable,workdir,authFile:realpathSync(join(codexHome,'auth.json')),installationFile:realpathSync(join(codexHome,'installation_id'))});
  if(!network)profile=profile.replace('(allow network-outbound)','');
  writeFileSync(profilePath,profile,{mode:0o600});
  const child=spawn('/usr/bin/sandbox-exec',['-f',profilePath,probe.executable,'--no-daemon','app-server','--listen','stdio://','-c','model_provider="openai"','-c','forced_login_method="chatgpt"'],{cwd:workdir,env:{PATH:'/usr/bin:/bin',HOME:homedir(),CODEX_HOME:home,TMPDIR:join(workdir,'tmp')},stdio:['pipe','pipe','pipe']});
  return await new Promise((resolve,reject)=>{
    let buffer='',bytes=0,done=false;const data=[];
    const finish=(error)=>{if(done)return;done=true;clearTimeout(timer);child.stdin.end();child.kill('SIGTERM');const killer=setTimeout(()=>child.kill('SIGKILL'),2000);killer.unref();child.once('close',()=>clearTimeout(killer));if(error)reject(error);else {try {const cache=JSON.parse(readFileSync(join(home,'models_cache.json'),'utf8'));const expected=cache.models.filter(m=>m.visibility==='list'&&(!m.input_modalities||m.input_modalities.includes('text')));const actual=normalizeWritingModels(data);if(canonicalModels(actual)!==canonicalModels(expected.map(m=>({model:m.slug,label:m.display_name,defaultEffort:m.default_reasoning_level,efforts:m.supported_reasoning_levels.map(e=>({value:e.effort}))}))))throw catalogError('WRITING_CATALOG_UNVERIFIED');resolve(data);}catch(e){reject(e);}}};
    const timer=setTimeout(()=>finish(catalogError('WRITING_CATALOG_TIMEOUT')),20000);
    const send=value=>child.stdin.write(JSON.stringify(value)+'\n');
    child.stdout.setEncoding('utf8');child.stdin.on('error',()=>{});child.stderr.on('data',()=>{});
    child.on('error',()=>finish(catalogError('WRITING_CATALOG_UNAVAILABLE')));child.on('close',()=>finish(catalogError('WRITING_CATALOG_UNAVAILABLE')));
    child.stdout.on('data',chunk=>{
      bytes+=chunk.length;if(bytes>2*1024*1024){finish(catalogError('WRITING_CATALOG_INVALID'));return;}
      buffer+=chunk;let at;
      while(!done&&(at=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,at);buffer=buffer.slice(at+1);
        try{
          const response=JSON.parse(line);if(response.error)throw catalogError('WRITING_CATALOG_UNAVAILABLE');
          if(response.id===1){if(response.result?.codexHome!==home||!response.result.userAgent?.includes('/'+probe.version+' '))throw catalogError('WRITING_CATALOG_IDENTITY_MISMATCH');send({method:'initialized'});send({id:2,method:'model/list',params:{limit:100,includeHidden:false}});}
          else if(response.id===2){if(!Array.isArray(response.result?.data))throw catalogError('WRITING_CATALOG_INVALID');data.push(...response.result.data);if(data.length>1000)throw catalogError('WRITING_CATALOG_INVALID');if(response.result.nextCursor)send({id:2,method:'model/list',params:{limit:100,includeHidden:false,cursor:response.result.nextCursor}});else finish();}
        }catch(error){finish(error);}
      }
    });
    send({id:1,method:'initialize',params:{clientInfo:{name:'workbench_catalog',version:'1'},capabilities:{experimentalApi:true}}});
  });
}
const canonicalModels=rows=>canonical(rows.map(m=>({model:m.model,defaultEffort:m.defaultEffort,efforts:m.efforts.map(e=>e.value)})).sort((a,b)=>a.model.localeCompare(b.model)));
export function normalizeWritingModels(rows) {
  if(!Array.isArray(rows))fail('WRITING_CATALOG_INVALID');
  const result=rows.filter(m=>m.hidden===false&&(!m.inputModalities||m.inputModalities.includes('text'))).map(m=>{
    name(m.model);name(m.displayName);
    const efforts=m.supportedReasoningEfforts?.map(e=>{name(e.reasoningEffort);return {value:e.reasoningEffort,description:String(e.description??'')};});
    if(!efforts?.length||new Set(efforts.map(e=>e.value)).size!==efforts.length||!efforts.some(e=>e.value===m.defaultReasoningEffort))fail('WRITING_CATALOG_INVALID');
    return {model:m.model,label:m.displayName,efforts,defaultEffort:m.defaultReasoningEffort};
  });
  if(!result.length||new Set(result.map(m=>m.model)).size!==result.length)fail('WRITING_CATALOG_INVALID');return result;
}

export function createWritingConfiguration({stagingRoot,accounts=[{id:'main',label:'主账号',codexHome:join(homedir(),'.codex')},{id:'alt',label:'副账号',codexHome:join(homedir(),'.codex-alt')}],discover=discoverWritingModels,probeCli=probeWritingCli}) {
  stagingRoot=absolute(stagingRoot);mkdirSync(stagingRoot,{recursive:true,mode:0o700});let catalogPromise;
  const executables=()=>[...new Set(accounts.flatMap(a=>writingExecutables(a.codexHome)))].sort((a,b)=>(b.match(/releases\/([0-9.]+)-/)?.[1]??'').localeCompare(a.match(/releases\/([0-9.]+)-/)?.[1]??'',undefined,{numeric:true}));
  async function catalog({refresh=false}={}) {
    if(refresh)catalogPromise=null;
    if(!catalogPromise)catalogPromise=Promise.all(accounts.map(async account=>{
      try{
        const identity=writingAccount(account.codexHome);let probe;
        for(const path of executables()){try{probe=probeCli(path,stagingRoot);break;}catch{}}
        if(!probe)fail('UNSUPPORTED_CODEX_CAPABILITY');
        const models=normalizeWritingModels(await discover({probe,codexHome:account.codexHome,stagingRoot}));
        if(writingAccount(account.codexHome).accountHash!==identity.accountHash)fail('WRITING_ACCOUNT_CHANGED');
        return {id:account.id,label:account.label,accountHash:identity.accountHash,cliVersion:probe.version,executableHash:probe.executableHash,codeModeHostHash:probe.codeModeHostHash,models,source:'codex-app-server/model/list',available:true};
      }catch(error){return {id:account.id,label:account.label,available:false,error:error.code??error.message};}
    }));
    return structuredClone(await catalogPromise);
  }
  async function resolve(selection) {
    keys(selection,['accountId','accountHash','cliVersion','executableHash','codeModeHostHash','model','reasoningEffort'],['accountId','accountHash','cliVersion','executableHash','codeModeHostHash','model','reasoningEffort'],'INVALID_WRITING_CONFIGURATION');
    const account=accounts.find(a=>a.id===selection.accountId);if(!account)fail('WRITING_ACCOUNT_NOT_AVAILABLE');
    if(writingAccount(account.codexHome).accountHash!==selection.accountHash)fail('WRITING_ACCOUNT_CHANGED');
    const path=executables().find(p=>hash(readFileSync(p))===selection.executableHash);if(!path)fail('WRITING_CLI_CHANGED');
    const probe=probeCli(path,stagingRoot);
    if(probe.version!==selection.cliVersion||probe.codeModeHostHash!==selection.codeModeHostHash)fail('WRITING_CLI_CHANGED');
    const models=normalizeWritingModels(await discover({probe,codexHome:account.codexHome,stagingRoot}));
    const model=models.find(m=>m.model===selection.model);if(!model||!model.efforts.some(e=>e.value===selection.reasoningEffort))fail('WRITING_MODEL_CONFIGURATION_UNAVAILABLE');
    const {accountId,accountHash,reasoningEffort,executableHash,codeModeHostHash}=selection;
    const configuration={accountId,accountHash,reasoningEffort,executableHash,codeModeHostHash};
    return {mode:'real',probe,codexHome:account.codexHome,model:selection.model,reasoningEffort,accountHash,stagingRoot,executor:{id:'codex-cli',version:probe.version,model:selection.model,configuration},accountLabel:account.label};
  }
  return Object.freeze({mode:'real',catalog,resolve});
}
