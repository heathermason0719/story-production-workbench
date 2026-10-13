import { fail } from './contracts.mjs';
import { finalizeObservedWav,originalObservedWav } from './wav-lengths.mjs';
import { protocolFacts } from './bailian-contract.mjs';

// Preserve the v1 packaging identity and historical WebSocket contract.
export function finalizeCosyWav(value,options){const r=finalizeObservedWav(value,options);if(r.packaging)r.packaging={schema:'cosyvoice-wav-lengths/v1',...r.packaging};return r;}
export const originalCosyWav=(bytes,p)=>originalObservedWav(bytes,p,'cosyvoice-wav-lengths/v1');

export function requireCosyCompletion(events,taskId,p){
 const facts=protocolFacts(events).filter(e=>e.path==='cosy'&&e.taskId===taskId);
 const stages=['run-task','task-started','task-finished','original-bytes'];
 const positions=stages.map(stage=>facts.findIndex(e=>e.stage===stage));
 if(positions.some((n,i)=>n<0||(i&&n<=positions[i-1]))||stages.some(stage=>facts.filter(e=>e.stage===stage).length!==1)||facts.some(e=>['task-failed','connection-error','local-stop'].includes(e.stage)))fail('MEDIA_STREAM_COMPLETION_REQUIRED');
 const original=facts[positions[3]];
 if(original.streamHash!==p.originalContentHash||original.streamBytes!==p.originalByteLength)fail('MEDIA_CONTENT_MISMATCH');
}
