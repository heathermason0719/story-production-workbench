import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync, chmodSync, symlinkSync, unlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createServiceCredentialStore } from '../src/service-credentials.mjs';

const root=resolve('tmp/u2/service-settings/credentials-tests');
mkdirSync(root,{recursive:true});
const directory=()=>join(mkdtempSync(join(root,'run-')),'private');
const synthetic='synthetic-only-credential-A-9384';

test('encrypted immutable credentials survive reopen, bind actor, and never persist plaintext',()=>{
  const dir=directory(), store=createServiceCredentialStore({directory:dir});
  const first=store.put({actorId:'member-a',secret:synthetic});
  const second=store.put({actorId:'member-a',secret:'synthetic-only-B'});
  assert.notEqual(first,second);
  assert.equal(store.get({actorId:'member-a',credentialRef:first}),synthetic);
  assert.equal(createServiceCredentialStore({directory:dir}).get({actorId:'member-a',credentialRef:first}),synthetic);
  assert.throws(()=>store.get({actorId:'member-b',credentialRef:first}),{code:'SERVICE_CREDENTIAL_UNAVAILABLE'});
  assert.equal(statSync(dir).mode&0o777,0o700);
  for(const name of readdirSync(dir)){
    assert.equal(statSync(join(dir,name)).mode&0o777,0o600);
    assert.equal(readFileSync(join(dir,name)).includes(Buffer.from(synthetic)),false);
    assert.equal(readFileSync(join(dir,name)).includes(Buffer.from('synthetic-only-B')),false);
  }
  assert.equal(store.fingerprint(synthetic),createServiceCredentialStore({directory:dir}).fingerprint(synthetic));
  assert.notEqual(store.fingerprint(synthetic),store.fingerprint('synthetic-only-B'));
});

test('credential tamper, missing master and insecure files fail closed without replacement',()=>{
  for(const damage of ['tamper','missing-master','permissions','symlink']){
    const dir=directory(),store=createServiceCredentialStore({directory:dir});
    const ref=store.put({actorId:'a',secret:synthetic});
    const file=join(dir,`${ref}.json`);
    if(damage==='tamper'){
      const data=JSON.parse(readFileSync(file,'utf8'));data.ciphertext=data.ciphertext.replace(/^./,data.ciphertext[0]==='A'?'B':'A');writeFileSync(file,JSON.stringify(data),{mode:0o600});
    }else if(damage==='missing-master')unlinkSync(join(dir,'master.key'));
    else if(damage==='permissions')chmodSync(file,0o644);
    else {const target=join(dir,'target');writeFileSync(target,'synthetic-only',{mode:0o600});unlinkSync(file);symlinkSync(target,file);}
    assert.throws(()=>createServiceCredentialStore({directory:dir}).get({actorId:'a',credentialRef:ref}),e=>['SERVICE_CREDENTIAL_UNAVAILABLE','INSECURE_SERVICE_STORAGE','CORRUPT_SERVICE_STORAGE'].includes(e.code));
    if(damage==='missing-master')assert.equal(readdirSync(dir).includes('master.key'),false);
  }
});

test('explicit storage rejects symlink roots, broad permissions and invalid credentials with sanitized errors',()=>{
  const dir=directory();mkdirSync(dir,{mode:0o700});
  const alias=dir+'-alias';symlinkSync(dir,alias);
  assert.throws(()=>createServiceCredentialStore({directory:alias}),{code:'INSECURE_SERVICE_STORAGE'});
  chmodSync(dir,0o755);
  assert.throws(()=>createServiceCredentialStore({directory:dir}),{code:'INSECURE_SERVICE_STORAGE'});
  const store=createServiceCredentialStore({directory:directory()});
  for(const secret of ['',null,'a\nb',' '.repeat(10),'x'.repeat(16385)])assert.throws(()=>store.put({actorId:'a',secret}),{code:'INVALID_SERVICE_SECRET'});
  assert.throws(()=>store.get({actorId:'a',credentialRef:'../../anything'}),{code:'SERVICE_CREDENTIAL_UNAVAILABLE'});
});
