import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {isAbsolute} from 'node:path';
import {fail} from './contracts.mjs';
const execute=promisify(execFile);
// A user-clicked native chooser. No shell, credentials, Vault discovery or reads.
export async function pickNoteLocation({file=false,platform=process.platform,run=execute}={}){
 if(platform!=='darwin')fail('NOTES_PICKER_UNAVAILABLE');
 try{const {stdout}=await run('/usr/bin/osascript',['-e','tell application "System Events"','-e','activate','-e',`POSIX path of (choose ${file?'file':'folder'} with prompt "${file?'重新定位这条笔记的 Markdown 文件':'请选择 Obsidian Vault 或工作台笔记文件夹'}")`,'-e','end tell'],{timeout:180000,maxBuffer:8192});const path=String(stdout??'').trim().replace(/\/$/,'');if(!isAbsolute(path))fail('NOTES_INVALID_LOCATION');return {path};}
 catch(e){if(/\(-128\)|User cancel(l)?ed/i.test(e.stderr??''))return {cancelled:true};if(e.code==='NOTES_INVALID_LOCATION')throw e;fail(e.killed?'NOTES_PICKER_TIMEOUT':'NOTES_PICKER_UNAVAILABLE');}
}
