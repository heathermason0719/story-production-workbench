// Local Markdown authority. Adapted from the earlier prototype's bounded file
// service; no prototype data, history store or migration is imported.
import {existsSync,lstatSync,realpathSync,accessSync,constants,mkdirSync,readdirSync,readFileSync,writeFileSync,openSync,writeSync,fsyncSync,closeSync,renameSync,unlinkSync,linkSync} from 'node:fs';
import {resolve,join,relative,isAbsolute,dirname,basename,sep} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {fail,id} from './contracts.mjs';
const digest=x=>createHash('sha256').update(x).digest('hex');
const folder='工作台笔记',marker='.workbench-notes.json',limit=512*1024;
const clean=x=>String(x).normalize('NFC').replace(/[\\/\x00-\x1f<>:"|?*]/g,' ').replace(/^[. ]+|[. ]+$/g,'').trim().slice(0,90)||'未命名';
function regular(path,code='NOTE_FILE_UNAVAILABLE',max=limit){try{const s=lstatSync(path);if(!s.isFile()||s.isSymbolicLink()||s.size>max)fail(code);return readFileSync(path,'utf8');}catch(e){if(e.code===code)throw e;fail(code);}}
function json(path){try{return JSON.parse(regular(path,'NOTES_METADATA_UNAVAILABLE',16*1024*1024));}catch{fail('NOTES_METADATA_UNAVAILABLE');}}
function atomic(path,text){const tmp=path+'.'+randomUUID()+'.tmp';let fd;try{fd=openSync(tmp,'wx',0o600);writeSync(fd,text);fsyncSync(fd);closeSync(fd);fd=undefined;renameSync(tmp,path);}finally{if(fd!==undefined)closeSync(fd);if(existsSync(tmp))unlinkSync(tmp);}}
function directory(path){try{if(lstatSync(path).isSymbolicLink()||!lstatSync(path).isDirectory())fail('NOTES_LOCATION_UNAVAILABLE');accessSync(path,constants.R_OK|constants.W_OK);return realpathSync(path);}catch{fail('NOTES_LOCATION_UNAVAILABLE');}}
function parse(raw,n){const m=/^---\r?\n([\s\S]*?)\r?\n---\r?\n(?:\r?\n)?/.exec(raw);if(!m)fail('NOTE_FILE_UNAVAILABLE');
 const scalar=k=>{const rows=m[1].split(/\r?\n/).filter(l=>l.startsWith(k+':'));if(rows.length!==1)fail('NOTE_FILE_UNAVAILABLE');const s=rows[0].slice(k.length+1).trim();try{return s.startsWith('"')?JSON.parse(s):s.startsWith("'")&&s.endsWith("'")?s.slice(1,-1).replaceAll("''", "'"):s;}catch{fail('NOTE_FILE_UNAVAILABLE');}};
 if(scalar('workbench_note')!==n.id)fail('NOTE_FILE_UNAVAILABLE');const title=scalar('title');if(typeof title!=='string'||!title.trim()||title.length>120)fail('NOTE_FILE_UNAVAILABLE');return {title,text:raw.slice(m[0].length),header:m[1]};}
export function createNoteStore(privateRoot){
 const base=resolve(privateRoot);
 function paths(actor){id(actor);return {file:join(base,actor+'.json'),journal:join(base,actor+'.pending.json')};}
 function load(actor){const {file}=paths(actor);return existsSync(file)?json(file):{binding:null,projects:{},notes:[],receipts:{}};}
 function root(state,actor){const b=state.binding;if(!b)fail('NOTES_SETUP_REQUIRED');if(directory(b.directory)!==b.directory)fail('NOTES_LOCATION_UNAVAILABLE');let m;try{m=json(join(b.directory,marker));}catch{fail('NOTES_LOCATION_UNAVAILABLE');}if(m.actor!==actor||m.id!==b.id)fail('NOTES_LOCATION_UNAVAILABLE');return b.directory;}
 function file(state,actor,rel){const r=root(state,actor);if(typeof rel!=='string'||isAbsolute(rel)||rel.split(/[\\/]/).some(p=>!p||p==='.'||p==='..'))fail('NOTE_FILE_UNAVAILABLE');const path=join(r,rel);for(let p=dirname(path);p!==r;p=dirname(p)){if(directory(p)!==p)fail('NOTE_FILE_UNAVAILABLE');}if(existsSync(path)&&lstatSync(path).isSymbolicLink())fail('NOTE_FILE_UNAVAILABLE');return path;}
 function read(state,actor,n){const path=file(state,actor,n.file),raw=regular(path),v=parse(raw,n);return {...n,title:v.title,text:v.text,revision:digest(raw),filePath:path,obsidianUrl:'obsidian://open?path='+encodeURIComponent(path)};}
 function persist(actor,state){mkdirSync(base,{recursive:true,mode:0o700});atomic(paths(actor).file,JSON.stringify(state));}
 function recover(actor,state){const jp=paths(actor).journal;if(!existsSync(jp))return state;const j=json(jp);if(j.next.binding.id!==state.binding?.id)fail('NOTES_LOCATION_UNAVAILABLE');j.next.binding=state.binding;const path=file(j.next,actor,j.file),tmp=file(j.next,actor,j.tmp);const raw=existsSync(path)?regular(path):null;
  if(raw!==null&&digest(raw)===j.target){/* file committed, metadata pending */}
  else if(!existsSync(tmp)&&raw!==null){parse(raw,j.next.notes.find(n=>n.file===j.file));/* renamed, then externally edited */}
  else if((raw===null?null:digest(raw))===j.before&&existsSync(tmp)&&digest(regular(tmp))===j.target){if(raw===null)linkSync(tmp,path);else renameSync(tmp,path);}
  else {if(existsSync(tmp))unlinkSync(tmp);unlinkSync(jp);fail('NOTE_CONFLICT');}
  persist(actor,j.next);if(existsSync(tmp))unlinkSync(tmp);unlinkSync(jp);return j.next;
 }
 function current(actor){return recover(actor,load(actor));}
 function find(state,noteId){id(noteId);const n=state.notes.find(n=>n.id===noteId);if(!n)fail('NOTE_NOT_FOUND');return n;}
 function unique(dir,name,extension=''){let n=name,i=2;while(existsSync(join(dir,n+extension)))n=name+'（'+i+++'）';return n+extension;}
 function finishFolder(state,actor){const pending=state.pendingFolder;if(!pending)return;const path=join(root(state,actor),pending.name);if(existsSync(path)){if(directory(path)!==path||readdirSync(path).length)fail('NOTES_FOLDER_CONFLICT');}else mkdirSync(path,{mode:0o700});state.projects[pending.key]=pending.name;delete state.pendingFolder;persist(actor,state);}
 function projectFolder(state,actor,project){const r=root(state,actor),key=project?.projectId??'inspiration';if(project)id(key);finishFolder(state,actor);let name=state.projects[key];
  if(!name){name=project?unique(r,clean(project.name)==='随手灵感'?'随手灵感（项目）':clean(project.name)):folderName();function folderName(){if(existsSync(join(r,'随手灵感')))fail('NOTES_FOLDER_CONFLICT');return '随手灵感';}state.pendingFolder={key,name};persist(actor,state);finishFolder(state,actor);}
  if(directory(join(r,name))!==join(r,name))fail('NOTE_FILE_UNAVAILABLE');return name;
 }
 return {
  status(actor){const s=load(actor);if(!s.binding)return {configured:false,available:false};try{root(s,actor);return {configured:true,available:true,path:s.binding.directory};}catch{return {configured:true,available:false,path:s.binding.directory};}},
  bind(actor,{path,kind}){const s=load(actor);if(typeof path!=='string'||!isAbsolute(path)||!['vault','root'].includes(kind))fail('NOTES_INVALID_LOCATION');const selected=directory(resolve(path)),target=kind==='root'?selected:join(selected,folder);let m;
   if(s.binding){const initializing=s.binding.initializing&&s.binding.directory===target;if(existsSync(join(target,marker))){m=json(join(target,marker));if(m.id!==s.binding.id||m.actor!==actor)fail('NOTES_RELOCATE_REQUIRED');}else if(!initializing)fail('NOTES_RELOCATE_REQUIRED');else if(existsSync(target)){directory(target);if(readdirSync(target).length)fail('NOTES_FOLDER_CONFLICT');}m??={id:s.binding.id,actor};}
   else if(existsSync(target)){directory(target);if(existsSync(join(target,marker))){m=json(join(target,marker));if(m.actor!==actor)fail('NOTES_LOCATION_OWNED');fail('NOTES_RELOCATE_REQUIRED');}if(readdirSync(target).length)fail('NOTES_FOLDER_CONFLICT');}
   if(!s.binding){m={id:randomUUID(),actor};s.binding={id:m.id,directory:target,initializing:true};persist(actor,s);}
   if(!existsSync(target))mkdirSync(target,{mode:0o700});const canonical=directory(target);if(!existsSync(join(target,marker)))writeFileSync(join(target,marker),JSON.stringify(m),{flag:'wx',mode:0o600});
   s.binding={id:m.id,directory:canonical};persist(actor,s);recover(actor,s);return this.status(actor);
  },
  list(actor,projectId){const s=current(actor);root(s,actor);return s.notes.filter(n=>n.projectId===projectId).map(n=>{try{return read(s,actor,n);}catch{return {...n,unavailable:true,title:basename(n.file,'.md'),text:''};}}).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));},
  metadata(actor,noteId){return structuredClone(find(load(actor),noteId));},
  read(actor,noteId){const s=current(actor);return read(s,actor,find(s,noteId));},
  locate(actor,noteId,path){const s=current(actor),n=find(s,noteId),r=root(s,actor);if(typeof path!=='string'||!isAbsolute(path))fail('NOTES_INVALID_LOCATION');const rel=relative(r,resolve(path));const selected=file(s,actor,rel);parse(regular(selected),n);n.file=rel;persist(actor,s);return read(s,actor,n);},
  save(actor,input){let s=current(actor);root(s,actor);id(input.commandId);const fingerprint=digest(JSON.stringify({...input,project:input.project?.projectId??null}));const receipt=s.receipts[input.commandId];if(receipt){if(receipt.fingerprint!==fingerprint)fail('NOTE_REQUEST_MISMATCH');const note=read(s,actor,find(s,receipt.id));return {...note,replayed:true,changedAfterSave:receipt.revision!==note.revision};}
   if(typeof input.title!=='string'||!input.title.trim()||input.title.length>120||/[\r\n\x00-\x1f]/.test(input.title))fail('NOTE_INVALID_TITLE');if(typeof input.text!=='string'||!input.text.trim()||Buffer.byteLength(input.text)>180000)fail('NOTE_INVALID_TEXT');
   const projectId=input.project?.projectId??null;let n=input.id?find(s,input.id):null,old=null,header;
   if(n){if(n.projectId!==projectId)fail('NOTE_SCOPE_MISMATCH');const prior=read(s,actor,n);if(prior.revision!==input.expected)fail('NOTE_CONFLICT');old=regular(prior.filePath);header=parse(old,n).header.replace(/^title:.*$/m,'title: '+JSON.stringify(input.title));}
   else{const duplicate=input.source&&s.notes.find(x=>x.projectId===projectId&&x.source?.key===input.source.key);if(duplicate)return {...read(s,actor,duplicate),duplicate:true};const parent=projectFolder(s,actor,input.project),name=unique(join(root(s,actor),parent),clean(input.title),'.md');n={id:randomUUID(),projectId,file:join(parent,name),source:input.source??null,createdAt:new Date().toISOString()};s.notes.push(n);header='workbench_note: '+JSON.stringify(n.id)+'\ntitle: '+JSON.stringify(input.title);}
   n.updatedAt=new Date().toISOString();const raw='---\n'+header+'\n---\n\n'+input.text;s.receipts[input.commandId]={fingerprint,id:n.id,revision:digest(raw)};
   const target=file(s,actor,n.file),tmp=n.file+'.'+randomUUID()+'.tmp',temp=file(s,actor,tmp);let fd=openSync(temp,'wx',0o600);try{writeSync(fd,raw);fsyncSync(fd);}finally{closeSync(fd);}
   mkdirSync(base,{recursive:true,mode:0o700});atomic(paths(actor).journal,JSON.stringify({next:s,file:n.file,tmp,before:old===null?null:digest(old),target:digest(raw)}));s=recover(actor,s);return read(s,actor,find(s,n.id));
  }
 };
}
