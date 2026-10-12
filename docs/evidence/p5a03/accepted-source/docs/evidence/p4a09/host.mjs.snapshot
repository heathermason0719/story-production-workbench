import { startWorkspace } from '../../../src/workspace.mjs';
process.once('message',async p=>{const host=await startWorkspace(p);process.send({url:host.url});process.once('SIGTERM',async()=>{await host.close();process.exit(0);});});
