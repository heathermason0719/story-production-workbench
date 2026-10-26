import {build} from 'esbuild';
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
await build({entryPoints:['web/rich-editor.js'],outfile:'web/editor.bundle.js',bundle:true,format:'esm',platform:'browser',target:['chrome110'],minify:true,legalComments:'external'});
// Retain full notices of packages actually included in the shipped bundle.
const packages=new Map(),lock=JSON.parse(readFileSync('package-lock.json','utf8'));
for(const dir of Object.keys(lock.packages).filter(p=>p&&existsSync(join(p,'package.json')))){
 const p=JSON.parse(readFileSync(join(dir,'package.json'),'utf8')),key=p.name+'@'+p.version;
 if(packages.has(key))continue;
 const license=readdirSync(dir).find(n=>/^licen[cs]e([.-]|$)/i.test(n));
 // Platform esbuild binaries carry the same license as their parent package.
 const file=license?join(dir,license):p.name.startsWith('@esbuild/')?'node_modules/esbuild/LICENSE.md':['hash.js','isarray'].includes(p.name)?join(dir,'README.md'):null;
 if(!file)throw Error('Missing license: '+key);
 packages.set(key,{license:p.license,text:readFileSync(file,'utf8')});
}
writeFileSync('web/editor.LICENSE.txt',[...packages].sort(([a],[b])=>a.localeCompare(b)).map(([name,p])=>`${name} — ${p.license}\n${p.text}`).join('\n\n--------------------\n\n'));
console.log(`Editor bundle built; ${packages.size} installed package licenses retained (including build dependencies).`);
