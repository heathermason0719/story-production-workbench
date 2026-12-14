import {join} from 'node:path';
import {existsSync,unlinkSync} from 'node:fs';
import {id,fail} from './contracts.mjs';
import {privateDirectory,immutableRecord,readPrivate} from './project-provisioning.mjs';

// A short-lived, private proof for the original host to receive an already
// submitted result. Never part of a project, a backup, a browser or a provider
// request. The immutable hash, original expiry, permissions and stop checks
// remain authoritative. Loading it never grants the ability to submit again.
export function shotTakeLeases(directory){
  const file=attemptId=>{id(attemptId);return attemptId+'.json';};
  function save({actorId,projectId},objectId,{attemptId,leaseUntil,leaseKey}){
    privateDirectory(directory);
    if(!/^[a-f0-9]{64}$/.test(leaseKey))fail('INVALID_EXECUTION_OWNERSHIP');
    immutableRecord(directory,file(attemptId),{actorId,projectId,objectId,attemptId,leaseUntil,leaseKey});
  }
  function load({actorId,projectId},objectId,attemptId){
    const path=join(directory,file(attemptId));
    if(!existsSync(path))return null;
    privateDirectory(directory);
    const lease=readPrivate(path);
    if(lease.actorId!==actorId||lease.projectId!==projectId||lease.objectId!==objectId||
        lease.attemptId!==attemptId||!/^[a-f0-9]{64}$/.test(lease.leaseKey))fail('INVALID_EXECUTION_OWNERSHIP');
    return lease;
  }
  function forget(e,objectId,attemptId){
    if(load(e,objectId,attemptId))unlinkSync(join(directory,file(attemptId)));
  }
  return {save,load,forget};
}
