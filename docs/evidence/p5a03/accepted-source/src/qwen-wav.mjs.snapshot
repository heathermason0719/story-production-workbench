import { finalizeObservedWav,originalObservedWav } from './wav-lengths.mjs';

// Independently observed Qwen Flash HTTP output. Mechanics are shared,
// while the provider identity and completion evidence remain distinct.
export function finalizeQwenWav(value,options){const r=finalizeObservedWav(value,options);if(r.packaging)r.packaging={schema:'qwen-tts-wav-lengths/v1',...r.packaging};return r;}
export const originalQwenWav=(bytes,p)=>originalObservedWav(bytes,p,'qwen-tts-wav-lengths/v1');
