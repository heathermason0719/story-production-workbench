import { randomUUID, timingSafeEqual } from 'node:crypto';
import { canonical, fail, keys, plain } from './contracts.mjs';
import { servicePrivateDirectory, serviceReadPrivate, serviceWritePrivateAtomic, serviceWithPrivateLock, validateServiceSecret } from './service-credentials.mjs';

const invalid='INVALID_SERVICE_CONFIG',corrupt='CORRUPT_SERVICE_STORAGE';
const clone=value=>structuredClone(value);
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const blankDefaults=()=>({image:null,video:null,audio:null,text:null});
const newActor=()=>({version:0,services:{},defaults:blankDefaults(),commands:{}});
const own=(object,key)=>Object.hasOwn(object,key)?object[key]:undefined;
function text(value,max=200){if(typeof value!=='string'||!value.trim()||value.length>max||/[\p{Cc}\p{Cs}]/u.test(value))fail(invalid);return value;}
function integer(value,min=0){if(!Number.isSafeInteger(value)||value<min)fail(invalid);return value;}
function jsonMetadata(value,depth=0){
  if(depth>8)fail(invalid);
  if(value===null||typeof value==='boolean')return;
  if(typeof value==='number'){if(!Number.isFinite(value))fail(invalid);return;}
  if(typeof value==='string'){text(value,2048);if(/https?:\/\//i.test(value))fail(invalid);return;}
  if(Array.isArray(value)){if(value.length>100)fail(invalid);value.forEach(item=>jsonMetadata(item,depth+1));return;}
  if(!plain(value)||Object.keys(value).length>100)fail(invalid);
  for(const [key,item]of Object.entries(value)){
    if(!key||key.length>100||/^(?:__proto__|constructor|prototype)$/i.test(key)||/(?:api.?key|secret|token|authorization|password|credential|endpoint|headers?|base.?url|url)$/i.test(key))fail(invalid);
    jsonMetadata(item,depth+1);
  }
}
function metadata(value){if(!plain(value))fail(invalid);jsonMetadata(value);if(Buffer.byteLength(canonical(value))>16384)fail(invalid);return clone(value);}
function profile(value){
  keys(value,['id','name','provider','enabled','region','workspaceId','defaults'],['name','provider','enabled'],invalid);
  text(value.name,200);if(!['openai','bailian'].includes(value.provider)||typeof value.enabled!=='boolean')fail(invalid);
  if(value.id!==undefined)text(value.id);
  if(value.region!==undefined&&!['beijing','singapore'].includes(value.region))fail(invalid);
  if(value.workspaceId!==undefined)text(value.workspaceId);
  if(value.defaults!==undefined){keys(value.defaults,['image','video','audio'],[],invalid);Object.values(value.defaults).forEach(metadata);}
  return clone(value);
}
function secretIntent(secret){
  if(secret===undefined)return {action:'keep'};
  keys(secret,['action','value'],['action'],'INVALID_SERVICE_SECRET');
  if(secret.action==='replace'){keys(secret,['action','value'],['action','value'],'INVALID_SERVICE_SECRET');validateServiceSecret(secret.value);}
  else if(['keep','remove'].includes(secret.action))keys(secret,['action'],['action'],'INVALID_SERVICE_SECRET');
  else fail('INVALID_SERVICE_SECRET');
  return secret;
}
function mediaSelection(selection){
  keys(selection,['serviceId','revision','model','options'],['serviceId','revision','model'],invalid);
  text(selection.serviceId);integer(selection.revision,1);text(selection.model);
  if(selection.options!==undefined)metadata(selection.options);
}
function textSelection(selection){
  keys(selection,['accountId','model','reasoningEffort','accountHash','cliVersion','executableHash','codeModeHostHash'],['accountId','model','reasoningEffort'],invalid);
  Object.values(selection).forEach(value=>text(value,500));
}
function publicService(record){return {...clone(record.profile),revision:record.revision,hasSecret:record.credentialRef!==null};}
function publicState(state){return {version:state.version,services:Object.values(state.services).filter(value=>!value.removed).map(value=>publicService(value.revisions.at(-1))),defaults:clone(state.defaults)};}
function requireCurrent(state,id){const entry=own(state.services,id);if(!entry||entry.removed)fail('SERVICE_NOT_FOUND');return entry;}
function active(record){if(!record.profile.enabled)fail('SERVICE_DISABLED');if(!record.credentialRef)fail('SERVICE_SECRET_REQUIRED');}
function hexEqual(a,b){return typeof a==='string'&&typeof b==='string'&&/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));}

// Validate authenticated state, rather than interpreting arbitrary JSON as current metadata.
function validatePayload(payload,identity){
  try{
    keys(payload,['schema','identity','actors'],['schema','identity','actors'],invalid);
    if(payload.schema!=='service-registry/v1'||payload.identity!==identity||!plain(payload.actors))fail(invalid);
    for(const [actorId,state]of Object.entries(payload.actors)){
      text(actorId);keys(state,['version','services','defaults','commands'],['version','services','defaults','commands'],invalid);integer(state.version);
      if(!plain(state.services)||!plain(state.commands))fail(invalid);
      keys(state.defaults,['image','video','audio','text'],['image','video','audio','text'],invalid);
      for(const [serviceId,entry]of Object.entries(state.services)){
        text(serviceId);keys(entry,['removed','revisions'],['removed','revisions'],invalid);
        if(typeof entry.removed!=='boolean'||!Array.isArray(entry.revisions)||!entry.revisions.length)fail(invalid);
        entry.revisions.forEach((record,index)=>{
          keys(record,['revision','profile','credentialRef'],['revision','profile','credentialRef'],invalid);
          if(record.revision!==index+1||record.profile?.id!==serviceId)fail(invalid);profile(record.profile);
          if(record.credentialRef!==null&&(typeof record.credentialRef!=='string'||!/^credential-[0-9a-f-]{36}$/.test(record.credentialRef)))fail(invalid);
        });
      }
      for(const [capability,selection]of Object.entries(state.defaults))if(selection!==null){
        if(capability==='text')textSelection(selection);
        else{mediaSelection(selection);const entry=requireCurrent(state,selection.serviceId),record=entry.revisions.at(-1);active(record);if(record.revision!==selection.revision)fail(invalid);}
      }
      if(Object.keys(state.commands).length!==state.version)fail(invalid);
      const versions=new Set();
      for(const [commandId,receipt]of Object.entries(state.commands)){
        text(commandId);keys(receipt,['fingerprint','result'],['fingerprint','result'],invalid);
        if(!/^[0-9a-f]{64}$/.test(receipt.fingerprint)||!plain(receipt.result)||!plain(receipt.result.state))fail(invalid);
        integer(receipt.result.version,1);if(receipt.result.version>state.version||versions.has(receipt.result.version))fail(invalid);versions.add(receipt.result.version);
        // Receipts contain only the sanitized public result, never command or secret intent.
        keys(receipt.result,['version','serviceId','revision','state'],['version','state'],invalid);
        if(receipt.result.serviceId!==undefined)text(receipt.result.serviceId);
        if(receipt.result.revision!==undefined)integer(receipt.result.revision,1);
        const snapshot=receipt.result.state;keys(snapshot,['version','services','defaults'],['version','services','defaults'],invalid);
        if(snapshot.version!==receipt.result.version||!Array.isArray(snapshot.services))fail(invalid);
        for(const publicProfile of snapshot.services){keys(publicProfile,['id','name','provider','enabled','region','workspaceId','defaults','revision','hasSecret'],['id','name','provider','enabled','revision','hasSecret'],invalid);const {revision,hasSecret,...config}=publicProfile;profile(config);integer(revision,1);if(typeof hasSecret!=='boolean')fail(invalid);}
        keys(snapshot.defaults,['image','video','audio','text'],['image','video','audio','text'],invalid);
        for(const [cap,selection]of Object.entries(snapshot.defaults))if(selection!==null)(cap==='text'?textSelection:mediaSelection)(selection);
      }
    }
  }catch{fail(corrupt);}
  return payload;
}

/** Private configuration only: no Core, model invocation, environment or external account lookup. */
export function createServiceRegistry({directory,credentialStore}){
  directory=servicePrivateDirectory(directory);
  if(!credentialStore||typeof credentialStore.put!=='function'||typeof credentialStore.get!=='function'||typeof credentialStore.fingerprint!=='function'||typeof credentialStore.authenticate!=='function')fail(invalid);
  const sign=payload=>credentialStore.authenticate(canonical(payload));
  const write=payload=>serviceWritePrivateAtomic(directory,'registry.json',JSON.stringify({payload,tag:sign(payload)}));
  let identityBytes=serviceReadPrivate(directory,'registry.identity',{optional:true,maxBytes:200});
  const initial=serviceReadPrivate(directory,'registry.json',{optional:true});
  if(!identityBytes){
    if(initial)fail(corrupt);
    serviceWithPrivateLock(directory,'registry.lock',()=>{
      // Recheck after acquiring exclusive initialization ownership.
      if(serviceReadPrivate(directory,'registry.identity',{optional:true})||serviceReadPrivate(directory,'registry.json',{optional:true}))fail(corrupt);
      const identity=randomUUID();serviceWritePrivateAtomic(directory,'registry.identity',identity);
      write({schema:'service-registry/v1',identity,actors:{}});
      identityBytes=Buffer.from(identity);
    });
  }
  const identity=identityBytes.toString('utf8');
  if(!/^[0-9a-f-]{36}$/.test(identity))fail(corrupt);
  const load=()=>{
    try{
      if(serviceReadPrivate(directory,'registry.identity',{maxBytes:200}).toString('utf8')!==identity)fail(corrupt);
      const doc=JSON.parse(serviceReadPrivate(directory,'registry.json').toString('utf8'));
      keys(doc,['payload','tag'],['payload','tag'],corrupt);
      if(!hexEqual(doc.tag,sign(doc.payload)))fail(corrupt);
      return validatePayload(doc.payload,identity);
    }catch(error){if(error?.code==='INSECURE_SERVICE_STORAGE')throw error;fail(corrupt);}
  };
  load();
  function mutate(command,type,intent,operation){
    text(command.actorId);text(command.commandId);integer(command.expectedVersion);
    const fingerprint=credentialStore.authenticate(canonical({type,actorId:command.actorId,commandId:command.commandId,expectedVersion:command.expectedVersion,...intent}));
    return serviceWithPrivateLock(directory,'registry.lock',()=>{
      const payload=load(),state=own(payload.actors,command.actorId)??newActor();
      const previous=own(state.commands,command.commandId);
      if(previous){if(!hexEqual(previous.fingerprint,fingerprint))fail('IDEMPOTENCY_CONFLICT');return clone(previous.result);}
      if(state.version!==command.expectedVersion)fail('SERVICE_VERSION_CONFLICT');
      const details=operation(state);state.version++;
      const result={version:state.version,...details,state:publicState(state)};
      state.commands={...state.commands,[command.commandId]:{fingerprint,result:clone(result)}};
      payload.actors={...payload.actors,[command.actorId]:state};
      validatePayload(payload,identity);write(payload);return clone(result);
    });
  }
  return Object.freeze({
    read(command){keys(command,['actorId'],['actorId'],invalid);text(command.actorId);return publicState(own(load().actors,command.actorId)??newActor());},
    outcome(command){keys(command,['actorId','commandId'],['actorId','commandId'],invalid);text(command.actorId);text(command.commandId);const receipt=own(own(load().actors,command.actorId)?.commands??{},command.commandId);return receipt?{status:'applied',result:clone(receipt.result)}:{status:'absent'};},
    save(command){
      keys(command,['actorId','commandId','expectedVersion','service','secret'],['actorId','commandId','expectedVersion','service'],invalid);
      const service=profile(command.service),secret=secretIntent(command.secret);
      const secretFingerprint=secret.action==='replace'?credentialStore.fingerprint(secret.value):null;
      return mutate(command,'save',{service,secretAction:secret.action,secretFingerprint},state=>{
        const serviceId=service.id??randomUUID(),existing=service.id?requireCurrent(state,serviceId):null;
        const current=existing?.revisions.at(-1);
        if(current&&current.profile.provider!==service.provider&&secret.action==='keep')fail('SERVICE_PROVIDER_SECRET_CHANGE_REQUIRED');
        let credentialRef=current?.credentialRef??null;
        if(secret.action==='replace')credentialRef=credentialStore.put({actorId:command.actorId,secret:secret.value});
        if(secret.action==='remove')credentialRef=null;
        const revision=(current?.revision??0)+1,record={revision,profile:{...service,id:serviceId},credentialRef};
        state.services={...state.services,[serviceId]:{removed:false,revisions:[...(existing?.revisions??[]),record]}};
        for(const capability of ['image','video','audio'])if(state.defaults[capability]?.serviceId===serviceId){
          state.defaults[capability]=!service.enabled||!credentialRef||current?.profile.provider!==service.provider?null:{...state.defaults[capability],revision};
        }
        return {serviceId,revision};
      });
    },
    remove(command){
      keys(command,['actorId','commandId','expectedVersion','serviceId'],['actorId','commandId','expectedVersion','serviceId'],invalid);text(command.serviceId);
      return mutate(command,'remove',{serviceId:command.serviceId},state=>{
        const entry=requireCurrent(state,command.serviceId);entry.removed=true;
        for(const capability of ['image','video','audio'])if(state.defaults[capability]?.serviceId===command.serviceId)state.defaults[capability]=null;
        return {serviceId:command.serviceId};
      });
    },
    setDefault(command){
      keys(command,['actorId','commandId','expectedVersion','capability','selection'],['actorId','commandId','expectedVersion','capability','selection'],invalid);
      if(!['image','video','audio','text'].includes(command.capability))fail(invalid);
      if(command.selection!==null)(command.capability==='text'?textSelection:mediaSelection)(command.selection);
      return mutate(command,'setDefault',{capability:command.capability,selection:command.selection},state=>{
        if(command.selection!==null&&command.capability!=='text'){
          const current=requireCurrent(state,command.selection.serviceId).revisions.at(-1);active(current);
          if(current.revision!==command.selection.revision)fail('SERVICE_REVISION_CONFLICT');
        }
        state.defaults[command.capability]=clone(command.selection);return {};
      });
    },
    resolve(command){
      keys(command,['actorId','serviceId','revision'],['actorId','serviceId'],invalid);text(command.actorId);text(command.serviceId);
      if(command.revision!==undefined)integer(command.revision,1);
      const state=own(load().actors,command.actorId)??newActor(),entry=own(state.services,command.serviceId);
      if(!entry||(command.revision===undefined&&entry.removed))fail('SERVICE_NOT_FOUND');
      const record=command.revision===undefined?entry.revisions.at(-1):entry.revisions[command.revision-1];
      if(!record)fail('SERVICE_NOT_FOUND');
      if(command.revision===undefined)active(record);
      if(!record.credentialRef)fail('SERVICE_SECRET_REQUIRED');
      return freeze({service:publicService(record),credentialRef:record.credentialRef,getApiKey:()=>credentialStore.get({actorId:command.actorId,credentialRef:record.credentialRef})});
    }
  });
}
