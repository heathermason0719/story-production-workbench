import MarkdownIt from 'markdown-it';
import {createHash} from 'node:crypto';
import {fail} from './contracts.mjs';
const md=new MarkdownIt({html:false,linkify:false,breaks:false});
md.renderer.rules.image=(tokens,i)=>md.utils.escapeHtml('[图片：'+tokens[i].content+']');
// Match the safe chat renderer's DOM text nodes, including Markdown's generated
// whitespace. Formatting and repeated phrases never become guessed offsets.
export function noteVisibleText(markdown){return md.render(markdown).replace(/<[^>]*>/g,'').replace(/&(?:#[xX][0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]+);/g,s=>md.utils.unescapeAll(s));}
export function captureNoteSource(turn,locator,selection){
 if(turn.status!=='completed'||!turn.assistantText)fail('NOTE_SOURCE_NOT_READY');
 const raw=turn.assistantText,visible=noteVisibleText(raw);let text=raw,excerpt=raw,range=null;
 if(selection){const {start,end,text:selected}=selection;if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>visible.length||visible.slice(start,end)!==selected||!selected.trim())fail('NOTE_SELECTION_CHANGED');range={start,end};excerpt=selected;text=selected.replace(/([\\`*{}\[\]()#+.!_>|~\-])/g,'\\$1');}
 const hash=createHash('sha256').update(raw).digest('hex'),key=createHash('sha256').update(JSON.stringify([locator,hash,range])).digest('hex');
 return {text,source:{...locator,range,hash,key,excerpt,label:'第 '+turn.sequence+' 轮讨论',capturedAt:new Date().toISOString()}};
}
