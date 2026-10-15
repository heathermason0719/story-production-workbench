import {canonical,fail,keys,name} from './contracts.mjs';

const digest = value => { if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) fail('INVALID_EXECUTOR_CONFIGURATION'); };
export function validateWritingIdentity(value) {
  const fields=['accountId','accountHash','reasoningEffort','executableHash','codeModeHostHash'];
  keys(value,fields,fields,'INVALID_EXECUTOR_CONFIGURATION');
  name(value.accountId);name(value.reasoningEffort);
  for(const k of ['accountHash','executableHash','codeModeHostHash'])digest(value[k]);
}
export function validateExecutor(executor) {
  keys(executor,['id','version','model','configuration'],['id','version','model'],'INVALID_CONTROL_COMMAND');
  for(const k of ['id','version','model'])name(executor[k]);
  if(executor.configuration!==undefined){if(executor.id!=='codex-cli')fail('INVALID_EXECUTOR_CONFIGURATION');validateWritingIdentity(executor.configuration);}
}
export function matchWritingProvenance(provenance,executor) {
  if(executor.configuration&&(provenance.cliVersion!==executor.version||provenance.executorId!==executor.id||provenance.model!==executor.model))fail('EXECUTOR_PROVENANCE_MISMATCH');
  if(canonical(provenance.configuration??null)!==canonical(executor.configuration??null))fail('EXECUTOR_PROVENANCE_MISMATCH');
}
