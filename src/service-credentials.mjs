import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { constants, closeSync, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, parse, resolve } from 'node:path';
import { canonical, fail, keys } from './contracts.mjs';

const storageError='CORRUPT_SERVICE_STORAGE';
const uid=()=>process.getuid?.();
const absent=error=>error?.code==='ENOENT';
export function servicePrivateDirectory(directory){
  if(typeof directory!=='string'||!directory||!isAbsolute(directory))fail('INSECURE_SERVICE_STORAGE');
  const target=resolve(directory),root=parse(target).root;
  let cursor=root;
  for(const part of target.slice(root.length).split('/').filter(Boolean)){
    cursor=join(cursor,part);
    try{const s=lstatSync(cursor);if(s.isSymbolicLink()||!s.isDirectory())fail('INSECURE_SERVICE_STORAGE');}
    catch(error){if(!absent(error))throwSanitized(error);mkdirSync(cursor,{mode:0o700});}
  }
  const stat=lstatSync(target);
  if((uid()!==undefined&&stat.uid!==uid())||(stat.mode&0o077)!==0)fail('INSECURE_SERVICE_STORAGE');
  return target;
}
function throwSanitized(error,code=storageError){
  if(['INSECURE_SERVICE_STORAGE','CORRUPT_SERVICE_STORAGE','SERVICE_STORAGE_BUSY'].includes(error?.code))throw error;
  fail(code);
}
function secureStat(stat,directory=false){
  if((directory?!stat.isDirectory():!stat.isFile())||(stat.mode&0o077)!==0||(uid()!==undefined&&stat.uid!==uid())||(!directory&&stat.nlink!==1))fail('INSECURE_SERVICE_STORAGE');
}
function syncDirectory(directory){let fd;try{fd=openSync(directory,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);secureStat(fstatSync(fd),true);fsyncSync(fd);}finally{if(fd!==undefined)closeSync(fd);}}
export function serviceReadPrivate(directory,name,{optional=false,maxBytes=16*1024*1024}={}){
  servicePrivateDirectory(directory);let fd;
  try{
    const path=join(directory,name),stat=lstatSync(path);
    if(stat.isSymbolicLink())fail('INSECURE_SERVICE_STORAGE');secureStat(stat);
    fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW);const opened=fstatSync(fd);secureStat(opened);
    if(opened.dev!==stat.dev||opened.ino!==stat.ino||opened.size>maxBytes)fail(storageError);
    return readFileSync(fd);
  }catch(error){if(optional&&absent(error))return null;throwSanitized(error);}
  finally{if(fd!==undefined)closeSync(fd);}
}
export function serviceWritePrivateAtomic(directory,name,bytes){
  servicePrivateDirectory(directory);
  if((typeof bytes!=='string'&&!Buffer.isBuffer(bytes))||Buffer.byteLength(bytes)>16*1024*1024)fail(storageError);
  // Existing final names must be secure regular files; do not silently replace links.
  serviceReadPrivate(directory,name,{optional:true});
  const temporary=join(directory,`.pending-${randomUUID()}`);let fd;
  try{
    fd=openSync(temporary,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
    writeFileSync(fd,bytes);fsyncSync(fd);closeSync(fd);fd=undefined;
    renameSync(temporary,join(directory,name));syncDirectory(directory);
  }catch(error){throwSanitized(error);}
  finally{if(fd!==undefined)closeSync(fd);/* Unconfirmed partials remain private and are never read as committed. */}
}
export function serviceWithPrivateLock(directory,name,operation){
  servicePrivateDirectory(directory);let fd;
  const path=join(directory,name);
  try{fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);writeFileSync(fd,'service-settings-writer/v1');fsyncSync(fd);}
  catch(error){if(error?.code==='EEXIST')fail('SERVICE_STORAGE_BUSY');throwSanitized(error);}
  try{return operation();}
  finally{closeSync(fd);unlinkSync(path);syncDirectory(directory);}
}
export function validateServiceSecret(secret){
  if(typeof secret!=='string'||!secret.trim()||secret.length>16384||/[\p{Cc}\p{Cs}]/u.test(secret))fail('INVALID_SERVICE_SECRET');
  return secret;
}
function actor(value){if(typeof value!=='string'||!value.trim()||value.length>200||/[\p{Cc}\p{Cs}]/u.test(value))fail('INVALID_SERVICE_CONFIG');}
const reference=value=>typeof value==='string'&&/^credential-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
const b64=(value,length)=>typeof value==='string'&&/^[A-Za-z0-9+/]*={0,2}$/.test(value)&&Buffer.from(value,'base64').toString('base64')===value&&(length===undefined||Buffer.from(value,'base64').length===length);

/** Trusted host-private storage. Never call from a browser or Agent interface. */
export function createServiceCredentialStore({directory}){
  directory=servicePrivateDirectory(directory);
  if(!existsSync(join(directory,'master.key'))){
    // A missing master in an initialized directory is loss/corruption, not permission to reset.
    if(readdirSync(directory).length)fail(storageError);
    serviceWithPrivateLock(directory,'master.lock',()=>{
      let fd;
      try{fd=openSync(join(directory,'master.key'),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);writeFileSync(fd,randomBytes(32));fsyncSync(fd);}
      catch(error){throwSanitized(error);}
      finally{if(fd!==undefined)closeSync(fd);}
    });
  }
  const master=()=>{const bytes=serviceReadPrivate(directory,'master.key',{maxBytes:32});if(bytes.length!==32)fail(storageError);return bytes;};
  master();
  const authenticate=(purpose,value)=>createHmac('sha256',master()).update(purpose+'\0').update(value).digest('hex');
  return Object.freeze({
    fingerprint(secret){validateServiceSecret(secret);return authenticate('credential-intent/v1',secret);},
    authenticate(value){if(typeof value!=='string')fail(storageError);return authenticate('registry-document/v1',value);},
    put({actorId,secret}){
      actor(actorId);validateServiceSecret(secret);
      const credentialRef=`credential-${randomUUID()}`,iv=randomBytes(12);
      const aad=canonical({schema:'service-credential/v1',actorId,credentialRef});
      const cipher=createCipheriv('aes-256-gcm',master(),iv);cipher.setAAD(Buffer.from(aad));
      const ciphertext=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
      const record={schema:'service-credential/v1',actorId,credentialRef,iv:iv.toString('base64'),ciphertext:ciphertext.toString('base64'),tag:cipher.getAuthTag().toString('base64')};
      serviceWritePrivateAtomic(directory,`${credentialRef}.json`,JSON.stringify(record));
      return credentialRef;
    },
    get({actorId,credentialRef}){
      actor(actorId);if(!reference(credentialRef))fail('SERVICE_CREDENTIAL_UNAVAILABLE');
      try{
        const bytes=serviceReadPrivate(directory,`${credentialRef}.json`,{maxBytes:32768});
        const record=JSON.parse(bytes.toString('utf8'));
        keys(record,['schema','actorId','credentialRef','iv','ciphertext','tag'],['schema','actorId','credentialRef','iv','ciphertext','tag'],'SERVICE_CREDENTIAL_UNAVAILABLE');
        if(record.schema!=='service-credential/v1'||record.actorId!==actorId||record.credentialRef!==credentialRef||!b64(record.iv,12)||!b64(record.tag,16)||!b64(record.ciphertext))fail('SERVICE_CREDENTIAL_UNAVAILABLE');
        const decipher=createDecipheriv('aes-256-gcm',master(),Buffer.from(record.iv,'base64'));
        decipher.setAAD(Buffer.from(canonical({schema:record.schema,actorId,credentialRef})));decipher.setAuthTag(Buffer.from(record.tag,'base64'));
        const secret=Buffer.concat([decipher.update(Buffer.from(record.ciphertext,'base64')),decipher.final()]).toString('utf8');
        validateServiceSecret(secret);return secret;
      }catch(error){if(['INSECURE_SERVICE_STORAGE',storageError].includes(error?.code))throw error;fail('SERVICE_CREDENTIAL_UNAVAILABLE');}
    }
  });
}
