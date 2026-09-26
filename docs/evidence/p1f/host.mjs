// Synthetic acceptance subprocess. Credentials travel only over the parent's pipe.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createConnection } from 'node:net';
import { startWorkspace, readWorkspacePolicy } from '../../../src/workspace.mjs';

const [root,policyFile,original]=process.argv.slice(2);
if(original){
  assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),e=>['EPERM','EACCES'].includes(e.code));
  // TEST-NET-1 is reserved for documentation. OS rejects before application data.
  const denied=await new Promise(resolve=>{
    const socket=createConnection({host:'192.0.2.1',port:9});
    socket.once('error',e=>resolve(['EPERM','EACCES'].includes(e.code)));
    socket.once('connect',()=>{socket.destroy();resolve(false);});
    socket.setTimeout(1000,()=>{socket.destroy();resolve(false);});
  });
  assert.equal(denied,true,'restored authority must deny non-loopback outbound connections');
}
const host=await startWorkspace({root,policy:readWorkspacePolicy(policyFile)});
process.stdout.write(JSON.stringify({sessions:host.sessions,originalReadDenied:!!original,nonLoopbackOutboundDenied:!!original})+'\n');
process.on('SIGTERM',async()=>{await host.close();process.exit(0);});
