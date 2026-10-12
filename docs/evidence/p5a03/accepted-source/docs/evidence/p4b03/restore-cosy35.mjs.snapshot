// The design preview is a private bundle attachment, not a Core dialogue blob.
// Verify and copy it independently before running the existing Core OS gate.
import assert from 'node:assert/strict';
import { readFileSync,mkdirSync,writeFileSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { hash,canonical } from '../../../src/contracts.mjs';
import { validateDesignedVoice } from '../../../src/cosy-design-contract.mjs';
import { inspectAudio } from '../../../src/audio-codec.mjs';
const [,destination,,file,,originalDesign]=process.argv.slice(2),bundle=dirname(file);
assert.throws(()=>readFileSync(join(originalDesign,'preview.wav')),e=>['EPERM','EACCES'].includes(e.code));
const receipt=validateDesignedVoice(JSON.parse(readFileSync(join(bundle,'design-receipt.json'))),'ws-bbvmt4369h4054cj'),bytes=readFileSync(join(bundle,'preview.wav'));
assert.equal(hash(bytes),receipt.preview.contentHash);
const actual=inspectAudio(bytes,{maxBytes:4*1024*1024,maxDurationMs:30000});
for(const [k,v] of Object.entries(receipt.preview))if(k!=='contentHash')assert.equal(actual[k],v);
const restored=destination+'-voice';mkdirSync(restored,{mode:0o700});
writeFileSync(join(restored,'preview.wav'),bytes,{flag:'wx',mode:0o600});
writeFileSync(join(restored,'design-receipt.json'),canonical(receipt),{flag:'wx',mode:0o600});
assert.equal(hash(readFileSync(join(restored,'preview.wav'))),receipt.preview.contentHash);
await import('./restore.mjs');
