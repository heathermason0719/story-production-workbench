import { StringDecoder } from 'node:string_decoder';
import { keys } from './contracts.mjs';

export const classifyCodexError=message=>/\b401\b|unauthori[sz]ed|authentication|not logged in|login required/i.test(message)?'AUTHENTICATION_FAILED':
  /\b429\b|rate.?limit|usage limit|quota exceeded/i.test(message)?'RATE_LIMITED':
  /not supported|unsupported|unknown model|model.*not.*available/i.test(message)?'UNSUPPORTED_CAPABILITY':'CODEX_ERROR';

// The adapter accepts observed CLI protocol, never an agent's success claim.
// A decoder keeps multibyte Unicode intact across arbitrary stdout chunking.
export class CodexProtocol {
  constructor({maxBytes=4*1024*1024,onEvent=()=>{}}={}) {
    this.decoder=new StringDecoder('utf8');this.pending='';this.bytes=0;this.maxBytes=maxBytes;this.onEvent=onEvent;
    this.events=[];this.diagnostics=[];this.sessionId=null;this.usage=null;this.output=null;this.completed=false;this.fatal=null;
  }
  diagnose(code,details={}) {this.diagnostics.push({code,...details});}
  push(chunk) {
    this.bytes+=chunk.length;
    if(this.bytes>this.maxBytes){this.fatal='PROTOCOL_OUTPUT_LIMIT';return;}
    this.pending+=this.decoder.write(chunk);this.lines();
  }
  lines() {
    let pos;while((pos=this.pending.indexOf('\n'))>=0){const line=this.pending.slice(0,pos);this.pending=this.pending.slice(pos+1);if(line.trim())this.event(line);}
  }
  event(line) {
    let e;try{e=JSON.parse(line);}catch{this.fatal='BAD_JSONL';this.diagnose('BAD_JSONL');return;}
    if(!e||typeof e.type!=='string'){this.fatal='BAD_JSONL';return;}
    this.events.push(e);try{this.onEvent(e);}catch{this.diagnose('EVENT_OBSERVER_FAILED');}
    if(e.type==='thread.started') {
      if(typeof e.thread_id!=='string'||!e.thread_id.trim()||e.thread_id.length>500){this.fatal='BAD_SESSION_ID';return;}
      if(this.sessionId!==null&&this.sessionId!==e.thread_id){this.fatal='SESSION_CHANGED';return;}
      this.sessionId=e.thread_id;
    } else if(e.type==='turn.completed') {
      this.completed=true;
      if(e.usage!==undefined) {
        const u=e.usage;
        if(!u||['input_tokens','cached_input_tokens','output_tokens'].some(k=>!Number.isSafeInteger(u[k])||u[k]<0)){this.diagnose('UNKNOWN_USAGE');return;}
        this.usage={inputTokens:u.input_tokens,cachedInputTokens:u.cached_input_tokens,outputTokens:u.output_tokens};
      }
    } else if(e.type==='turn.failed'||e.type==='error') {
      this.fatal=classifyCodexError(e.message??e.error?.message??'');this.diagnose(this.fatal);
    } else if(e.type==='item.completed'&&e.item?.type==='agent_message') {
      // Commentary messages do not become the final artifact.
      if(e.item.phase==='commentary')return;
      try {
        const out=JSON.parse(e.item.text);keys(out,['schema','text'],['schema','text'],'BAD_OUTPUT_SCHEMA');
        if(out.schema!=='text/v1'||typeof out.text!=='string'||!out.text.trim()||Buffer.byteLength(out.text)>524288)throw Error('schema');
        this.output=out;
      } catch{this.fatal='BAD_OUTPUT_SCHEMA';this.diagnose('BAD_OUTPUT_SCHEMA');}
    } else if(!['turn.started','item.started','item.updated','item.completed'].includes(e.type))this.diagnose('UNKNOWN_EVENT',{type:e.type});
  }
  finish({exitCode,signal,stderr=''}) {
    this.pending+=this.decoder.end();this.lines();if(this.pending.trim()){this.event(this.pending);this.pending='';}
    let diagnostic=this.fatal;
    // Successful protocol completion is authoritative. Optional runtime/cache
    // diagnostics (including numeric timestamps) are not authentication errors.
    if(!diagnostic&&!this.completed&&stderr&&/\b401\b|unauthori[sz]ed|authentication|\b429\b|rate.?limit|not supported/i.test(stderr))diagnostic=classifyCodexError(stderr);
    if(!diagnostic&&this.completed&&!this.output)diagnostic='EMPTY_FINAL_OUTPUT';
    if(!diagnostic&&signal)diagnostic='PROCESS_INTERRUPTED';
    if(!diagnostic&&exitCode!==0)diagnostic='ABNORMAL_EXIT';
    if(!diagnostic&&!this.output)diagnostic='EMPTY_FINAL_OUTPUT';
    if(!diagnostic&&!this.completed)diagnostic='MISSING_TURN_COMPLETION';
    const uncertain=['PROCESS_INTERRUPTED','ABNORMAL_EXIT','MISSING_TURN_COMPLETION'].includes(diagnostic);
    return {status:diagnostic?(uncertain?'unknown':'failed'):'succeeded',diagnostic,diagnostics:this.diagnostics,
      sessionId:this.sessionId,usage:this.usage,amount:null,output:this.output,events:this.events,exitCode,signal};
  }
}
