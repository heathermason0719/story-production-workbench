// Run against the original /studio on a throwaway Core. No real accounts or remote services.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {productionPreviewFixture,scriptSample} from '../../../tests/production-preview-support.mjs';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||join(process.env.HOME,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const out=resolve(process.argv[2]??'');
assert(out.startsWith(resolve('tmp/u2/creative-flow')+sep)&&!existsSync(out),'Use a new directory in tmp/u2/creative-flow/');
mkdirSync(out,{recursive:true});
const report={ok:false,scenario:process.argv[3]??'all',checks:[],errors:[],remote:[],writes:[],reads:{},screens:[],source:{}};
const bind=['src/workspace-application.mjs','src/core.mjs','web/studio-api.js','web/studio-help.js','web/studio-shot-focus.js','web/studio-views.js','web/studio-film-map.js','web/studio-film-model.js','web/studio-film-pages.js','web/studio-film-versions.js','web/studio-film-session.js','web/studio-media.js','web/studio.html','web/studio.js','web/studio-state.js','web/studio-presentation.js','web/studio-production.js','web/studio-editor.js','web/studio-assistant.js','web/studio-map.js','web/studio-focus.css','web/studio-map.css','web/studio-production.css','web/editor.bundle.js','src/production-service.mjs','tests/production-preview-support.mjs','docs/evidence/u2/film-map-browser.mjs','docs/evidence/u2/film-map-creation.mjs','docs/evidence/u2/film-map-director.mjs','web/studio-media.css','src/production.mjs','src/production-draft.mjs','web/rich-editor.js','web/writing-client.js'];
bind.push('web/studio-creation.js','web/studio-production-generation.js','web/studio-story-draft.js');
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
for(const path of bind)report.source[path]=hash(path);
let browser,s,page,stage='合成作品、两镜分镜和三份素材';
const pass=name=>{report.checks.push(name);console.log('✓',name);};
const snap=async name=>{await page.screenshot({path:join(out,name+'.png'),animations:'disabled'});report.screens.push(name);};
try{
 s=await productionPreviewFixture({directory:join(out,'w')});
 for(const i of [0,1,2])await s.importAsset(i);
 const {targetId:objectId,projectId}=s.p;
 const {routeId}=(await s.call('listStoryRoutes')).routes.find(r=>r.isDefault);
 const doc=()=>s.call('readStoryDocument',{routeId,objectId,revisionId:null,directionId:null});
 const initial=await doc(),direction=initial.story.branchId;
 const ending='她把录音带翻过来。标签上写着，给明天的我。';
 await s.call('saveDraft',{commandId:randomUUID(),objectId,branchId:direction,expectedDraftVersion:0,baseRevisionId:s.original.revisionId,text:scriptSample+'\n'+ending});
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 page=await browser.newPage({viewport:{width:1440,height:920}});page.setDefaultTimeout(6500);
 page.on('pageerror',e=>report.errors.push(e.message));
 await page.route('**/*',async r=>{const url=r.request().url();if(!/^(blob:|data:)/.test(url)&&new URL(url).origin!==s.origin){report.remote.push(new URL(url).origin);return r.abort();}return r.continue();});
 page.on('request',req=>{
  if(!req.url().endsWith('/api/v1'))return;
  const {method}=req.postDataJSON();if(/^(read|list|inspect)/.test(method))report.reads[method]=(report.reads[method]??0)+1;else report.writes.push(method);
 });
 const $=selector=>page.locator(selector),visible=selector=>$(selector).first().waitFor({state:'visible'}),click=selector=>$(selector).first().click(),esc=()=>page.keyboard.press('Escape');
 const map='#studio-film-map',tab=id=>click('[data-film-tab="'+id+'"]'),editor='#studio-editor .ProseMirror';
 const moveToEnd=async()=>{
  // Exercise browser input and wait for both the DOM and the editor's selection counter.
  // A synthetic Range followed immediately by insertText can race selectionchange.
  await $(editor).click();
  await page.keyboard.press(process.platform==='darwin'?'Meta+ArrowDown':'Control+End');
  await page.waitForFunction(selector=>{
   const n=document.querySelector(selector),selection=getSelection();
   if(n!==document.activeElement||!selection.isCollapsed||!n.contains(selection.focusNode))return false;
   const tail=document.createRange();tail.selectNodeContents(n);
   tail.setStart(selection.focusNode,selection.focusOffset);
   return !tail.toString()&&!document.querySelector('#studio-save-draft').nextElementSibling.innerText.includes('已选 ');
  },editor);
 };
 const homeButton='#studio-map-open',mapButton='#studio-history-open';
 const destinations=async()=>{
  const labels=await page.evaluate(ids=>ids.map(id=>{
   const n=document.querySelector(id),r=n.getBoundingClientRect(),bar=document.querySelector('#topbar');
   const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   if(!bar.contains(n)||bar.scrollWidth>bar.clientWidth+1||!n.contains(top)||!r.width||r.right>innerWidth||r.left<0||r.bottom>bar.getBoundingClientRect().bottom+1)return null;
   return n.innerText.trim();
  }),[homeButton,mapButton]);
  assert.deepEqual(labels,['作品首页','导航地图'],'两个入口应当在当前作品的顶部直接可点');
 };
 const open=async query=>{await page.goto(s.getLink('/studio?'+new URLSearchParams(query)));await visible('body[data-status="ready"]');};
 const directorOnly=process.argv.includes('--director-only'),idleOnly=process.argv.includes('--idle-only');
 if(idleOnly){
  stage='空闲页面的定时读取';
  const seen=[];report.idle={};report.idleWindowMs=6250;
  page.on('request',req=>{if(req.url().endsWith('/api/v1'))seen.push(req.postDataJSON().method);});
  const idle=async name=>{
   await page.waitForLoadState('networkidle');
   // Allow lazy images and action-triggered reads to settle before sampling.
   await page.waitForTimeout(1200);
   seen.length=0;
   await page.waitForTimeout(report.idleWindowMs);
   report.idle[name]=[...seen];
   console.log(name,seen.join(',')||'quiet');
  };
  await open({project:projectId});await visible('[data-film-shot]');await idle('map');
  await tab('script');await click('[data-film-write]');await visible(editor);
  if(await $('#toggle-agent').getAttribute('aria-expanded')==='true')await click('#close-agent');
  await idle('writing');
  await click('#toggle-agent');await visible('#assistant-instruction');await click('#creation-toggle');
  await visible('#studio-creation-panel');await idle('assistant');
  await click('#close-agent');await esc();await tab('shots');await click('.film-grid [data-film-shot]');await visible('[data-shot-focus]');
  await idle('shot');
  await open({project:projectId,panel:'materials'});await visible('#studio-media');
  await idle('media');
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.remote,[]);
  assert.deepEqual(report.idle,{map:[],writing:[],assistant:[],shot:[],media:[]});
  assert.deepEqual(report.writes,[]);
  pass(stage);
 }
 if(!idleOnly&&!directorOnly&&!process.argv.includes('--create-only')){
 stage='从作品直接看全片';
 await open({project:projectId});
 assert.equal(await $(map).isVisible(),true,'进入作品应看见全片地图');
 await visible('[data-film-shot]');
 assert.deepEqual(await $('[data-film-tab] .film-tab-name').allTextContents(),['全片','故事','人物','场景','剧本','分镜','声音','素材','试映']);
 assert.equal(await $('[data-film-shot]').count(),2);
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-film-shot] img')].filter(i=>i.complete&&i.naturalWidth).length===2);
 assert.match(await $(map).innerText(),/一封晚到的信/);
 await snap('film');pass(stage);
 stage='从作品首页看历史版本，收起地图或直接回到全片';
 await destinations();await tab('story');await visible('[data-film-manuscript]');
 const ideaId=await $('[data-film-manuscript]').getAttribute('data-film-manuscript');
 assert(ideaId&&ideaId!==objectId);
 await click(mapButton);await visible('#studio-map-body [data-map-object]');await destinations();
 assert.equal(await $('#studio-map-title').innerText(),'导航地图');
 assert.equal(await $('.sm-focus-card').getAttribute('data-map-object'),ideaId,'从故事页进入，应先看到正在看的故事');
 await click('.sm-manage>summary');await visible('#studio-map-rename-route');
 await click('#studio-map-search');assert.equal(await $('.sm-manage').evaluate(n=>n.open),false);
 await click('.sm-manage>summary');await esc();
 assert.equal(await $('.sm-manage').evaluate(n=>n.open),false);
 assert.equal(await $('#studio-story-map').isVisible(),true);
 assert.equal(await $('#studio-map-tab-history').innerText(),'历史版本');
 await click('#studio-map-tab-history');
 await visible('#studio-map-document');
 assert.equal(await $('#studio-map-document').inputValue(),ideaId);
 await $('#studio-map-document').selectOption(objectId);
 await visible('[data-map-revision="'+s.original.revisionId+'"]');
 await snap('history');
 await click('[data-map-revision="'+s.original.revisionId+'"] button');
 await visible('#studio-map-reader');await destinations();
 assert.equal(await $('#studio-map-continue').innerText(),'从这稿另写');
 assert.equal(await $('#studio-map-review').innerText(),'审阅这稿');
 assert.match(await $('.sm-title-row h3').innerText(),/最后一格/);
 assert.equal(await $('#studio-map-back').innerText(),'← 返回历史版本');
 assert.doesNotMatch(await $('#studio-story-map').innerText(),/准确稿件|稿件历程|保存版本，只读回看|另开一份写法/);
 await snap('read-saved');
 await click('#studio-map-continue');await visible('#studio-map-action-confirm');
 assert.equal(await $('#studio-map-carry-references').count(),0,'没有引用时不问是否带上旧参考');
 await click('#studio-map-action-cancel');
 await click(mapButton);await visible('.sm-focus-card');
 await esc();
 await visible('[data-film-stage="story"]');
 await click(mapButton);await visible('#studio-map-body [data-map-object]');
 await click(homeButton);await visible('.film-cover h1');
 assert.equal(await $('#studio-story-map').count(),0);assert.deepEqual(report.writes,[]);pass(stage);
 stage='片名菜单点外面收起，保留原有明暗主题';
 const menu='#studio-project-menu',openMenu=()=>click(menu+'>summary');
 const menuOpen=()=>$(menu).evaluate(n=>n.open);
 const palette=()=>page.evaluate(async()=>{
  const selected=document.querySelector('[data-film-tab][aria-current=page]');
  await Promise.all(selected.getAnimations().map(animation=>animation.finished));
  const style=selector=>getComputedStyle(document.querySelector(selector));
  return [style('.studio-project-menu-content').backgroundColor,style('#studio-film-map').backgroundColor,
    getComputedStyle(selected).color];
 });
 await openMenu();assert(await menuOpen());
 await click('.film-cover h1');
 assert.equal(await menuOpen(),false,'点击片名菜单外的内容应收起菜单');
 await openMenu();await click('#btn-theme-toggle');
 assert.equal(await menuOpen(),false,'收起菜单不拦截外部按钮的第一次点击');
 assert.equal(await $('#btn-theme-toggle').getAttribute('aria-pressed'),'true');
 await tab('story');await visible('[data-film-stage="story"]');
 await openMenu();const dark=await palette();await snap('dark-project-menu');
 assert.deepEqual(dark,['rgb(21, 21, 31)','rgb(21, 21, 31)','rgb(180, 154, 228)']);
 await esc();assert.equal(await menuOpen(),false);assert(await $(map).isVisible());
 await click('#btn-theme-toggle');await openMenu();const light=await palette();await snap('light-project-menu');
 assert.deepEqual(light,['rgb(252, 252, 254)','rgb(252, 252, 254)','rgb(120, 89, 180)']);
 await click('#studio-tabs [data-panel=overview]');
 assert.equal(await menuOpen(),false);await visible('.film-cover h1');pass(stage);
 stage='预览只读并且以正在写的结尾为准';
 await tab('script');await visible('[data-film-manuscript]');
 assert.match(await $('[data-film-manuscript]').innerText(),/给明天的我/);
 assert.equal(await $('[data-film-version]').isVisible(),false);
 await snap('script');await click('[data-film-versions]');await click('[data-film-version]');
 await visible('[data-film-preview]');assert.doesNotMatch(await $('[data-film-preview]').innerText(),/给明天的我/);
 await esc();assert.match(await $('[data-film-manuscript]').innerText(),/给明天的我/);
 for(const id of ['story','characters','scenes','shots','sound','materials','screening']){
  await tab(id);await visible('[data-film-stage="'+id+'"]');
  if(id==='sound'){assert.match(await $(map).innerText(),/一轻一重/);await visible(map+' audio');await snap('sound');}
  if(id==='screening'){await click('[data-film-watch]');await visible('[data-film-player]');await snap('screening');await esc();}
 }
 assert.deepEqual(report.writes,[]);assert.equal((await doc()).story.revisionId,s.original.revisionId);pass(stage);
 stage='从导航地图直接打开当前文稿';
 await click(homeButton);await visible('.film-cover h1');await click(mapButton);
 await visible('.sm-focus-card [data-map-open-document]');
 assert.equal(await $('.sm-focus-card [data-map-open-document]').innerText(),'打开文稿');
 await click('.sm-focus-card [data-map-open-document]');await visible(editor);
 assert.match(await $(editor).innerText(),/给明天的我/);
 assert.equal(await $('#studio-story-map').count(),0);
 assert.equal(await $(editor).evaluate(n=>n===document.activeElement),true);
 assert.deepEqual(report.writes,[]);await click(homeButton);await visible('.film-cover h1');pass(stage);
 stage='拿起剧本、临时翻地图、回到原处打字和撤销';
 await tab('script');await click('[data-film-write]');await visible(editor);
 await destinations();
 const prose=$(editor);await moveToEnd();
 await prose.evaluate(n=>{window.editorAtStart=n;});
 await page.keyboard.insertText('听见空白磁带的沙沙声。');
 await click(mapButton);await visible('#studio-map-body [data-map-object]');await destinations();
 await click('.sm-focus-card .sm-card-version');await visible('#studio-map-reader');
 assert.equal(await $('#studio-map-reference').innerText(),'放在旁边参考');
 await snap('reader-while-writing');
 await click(homeButton);await visible('.film-cover h1');await destinations();
 await click('#studio-film-back');await visible(editor);
 assert(await prose.evaluate(n=>window.editorAtStart===n&&document.activeElement===n));
 assert.match(await prose.innerText(),/空白磁带的沙沙声。/);
 await esc();await tab('script');await visible('[data-film-manuscript]');assert.match(await $(map).innerText(),/空白磁带/);
 await tab('shots');await esc();
 assert(await prose.evaluate(n=>window.editorAtStart===n&&document.activeElement===n));
 await click(homeButton);await visible('.film-cover h1');
 await click(mapButton);await visible('.sm-focus-card [data-map-open-document]');
 assert.equal(await $('.sm-focus-card [data-map-open-document]').innerText(),'接着写');
 await click('.sm-focus-card [data-map-open-document]');await visible(editor);
 assert(await prose.evaluate(n=>window.editorAtStart===n&&document.activeElement===n));
 await page.keyboard.insertText('切黑。');assert.match(await prose.innerText(),/沙沙声。切黑。/);
 await click('#studio-format-undo');assert.doesNotMatch(await prose.innerText(),/切黑/);
 await snap('writing');pass(stage);
 stage='直接从地图改第二镜并保留未保存修改与选区';
 await click('#studio-map-open');await tab('shots');await $('[data-film-shot]').nth(1).click();
 const shot='[id^="production-description-"]:visible';await visible(shot);
 await destinations();
 assert.match(await $(shot).last().inputValue(),/切地面低角度/);
 const field=$(shot).last();await field.fill('从门缝扫过，信封才落到脚边。');
 await field.evaluate(n=>{n.focus();n.setSelectionRange(2,7);window.lastShot=n;});
 await click(mapButton);await visible('#studio-map-body [data-map-object]');await esc();
 assert(await field.evaluate(n=>document.activeElement===n&&n===window.lastShot&&n.selectionStart===2&&n.selectionEnd===7));
 await esc();await tab('shots');assert.match(await $(map).innerText(),/才落到脚边/);
 await esc();assert(await field.evaluate(n=>document.activeElement===n&&n===window.lastShot&&n.selectionStart===2&&n.selectionEnd===7));
 await snap('shot');pass(stage);
 stage='明暗主题、窄窗与长内容';
 await esc();await tab('home');await click('#btn-theme-toggle');
 for(const w of [481,580,581,690,691,800,801,900,1024]){
  await page.setViewportSize({width:w,height:620});
  await destinations();
 }
 for(const [w,h]of [[1866,512],[1280,740],[768,780],[390,844],[320,650]]){
  await page.setViewportSize({width:w,height:h});
  await destinations();await click(mapButton);await visible('#studio-map-body [data-map-object]');await destinations();
  if(w===1280||w===390)await snap('navigation-'+w);
  if(w===1866||w===390||w===320){
   await click('.sm-focus-card .sm-card-version');await visible('#studio-map-reader');await destinations();
   await snap('dark-reader-'+w);
   const bounds=await page.evaluate(()=>['#studio-map-close','#studio-map-continue','#studio-map-review'].filter(id=>{
    const r=document.querySelector(id).getBoundingClientRect();
    return r.left<0||r.right>innerWidth||(id==='#studio-map-close'&&r.bottom>innerHeight);
   }));
   assert.deepEqual(bounds,[],w+' / 阅读页的按钮应该能点到');
  }
  await click(homeButton);await visible('.film-cover h1');
  for(const id of ['home','script','shots','sound','screening']){
   await tab(id);await visible('[data-film-stage="'+id+'"]');
   const overflow=await page.evaluate(()=>['html','#studio-film-map','.film-page'].filter(k=>{const n=document.querySelector(k);return n&&n.scrollWidth>n.clientWidth+1;}));
   assert.deepEqual(overflow,[],w+' / '+id+' 不应整页横向滚动');
   if(id==='home'||w===390)await snap('dark-'+w+'-'+id);
  }
 }
 pass(stage);
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.remote,[]);
 assert.equal(report.writes.some(m=>!['saveDraft'].includes(m)),false);
 assert.equal(report.reads.readWritingState??0,0);
 await page.setViewportSize({width:1360,height:860});await tab('materials');await visible('.film-asset-caption');
 const requested=s.plan.proposal.requirements[2].requirementId;
 await click('[data-film-filter=image]');
 assert(await $('.film-asset:visible').count()>=2);
 assert.equal(await $('.film-asset:not([data-kind=image]):visible').count(),0);
 assert.doesNotMatch(await $('.film-materials').innerText(),/为本镜头准备画面参考/);
 await $('.film-asset:visible').nth(1).locator('img').click();
 await page.waitForFunction(id=>document.querySelector('#media-requirement')?.value===id,requested);
 await visible('#media-candidate-work .media-player img');await destinations();
 assert.equal(await $('#media-plan').isVisible(),false);assert.equal(await $('#media-version').isVisible(),false);
 assert.equal(await $('#media-candidate-work .media-preview').count(),1);
 await snap('media');assert.equal(report.writes.some(m=>m!=='saveDraft'),false);
 await $('#media-review-note').fill('镜子里的光能不能再低一点？');
 await $('#media-review-note').evaluate(n=>n.setSelectionRange(3,7));
 await esc();await visible('[data-film-stage="materials"]');await esc();
 assert(await $('#media-review-note').evaluate(n=>n===document.activeElement&&n.selectionStart===3&&n.selectionEnd===7));
 await click('#media-return-source');await visible(shot);
 assert.equal(await field.inputValue(),'从门缝扫过，信封才落到脚边。');
 assert(await field.evaluate(n=>n===document.activeElement));
 await esc();await tab('materials');
 await $('.film-asset-caption').nth(2).click();
 await visible('#media-review-note');assert.equal(await $('#media-review-note').inputValue(),'镜子里的光能不能再低一点？');
 await page.setViewportSize({width:390,height:840});await click('#media-change-shot');await visible('#media-requirement');
 assert(await $('#media-requirement').evaluate(n=>{const r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;}));
 await snap('media-phone');await click('#media-change-shot');await page.setViewportSize({width:1360,height:860});
 await esc();await visible('[data-film-stage="materials"]');await tab('shots');
 assert.match(await $(map).innerText(),/才落到脚边/);
 pass('素材直接看图并回到有修改的第二镜，保留输入、选区和未发出的意见');
 stage='同片不同写法的分镜修改分别保留';
 const route=await s.call('readStoryRoute',{routeId});
 const variant=await s.call('forkStoryRoute',{commandId:randomUUID(),routeId,expectedVersion:route.version,expectedToken:route.token,name:'没有落地的信'});
 const change=async id=>{
   await click('#studio-project-menu>summary');await click('#studio-files-menu');
   await visible('#studio-files-dialog[open]');await $('#studio-files-route').selectOption(id);
   await page.waitForFunction(id=>document.querySelector('#studio-files-route')?.value===id&&document.querySelector('#studio-files-dialog').getAttribute('aria-busy')==='false',id);
   await click('#document-tree [data-object-id="'+objectId+'"]');
   await page.waitForFunction(id=>new URLSearchParams(location.search).get('route')===id&&document.body.dataset.status==='ready'&&!document.querySelector('#studio-files-dialog').open,id);
   await visible(editor);await click('#studio-map-open');await tab('shots');await visible('[data-film-shot]');
 };
 await change(variant.routeId);
 assert.doesNotMatch(await $(map).innerText(),/才落到脚边/);
 await $('[data-film-shot]').nth(1).click();
 await visible(shot);assert.match(await field.inputValue(),/切地面低角度/);
 await field.fill('门缝里透出一线光。');
 await esc();await change(routeId);
 assert.match(await $(map).innerText(),/才落到脚边/);
 await $('[data-film-shot]').nth(1).click();await visible(shot);
 assert.equal(await field.inputValue(),'从门缝扫过，信封才落到脚边。');
 await esc();await change(variant.routeId);assert.match(await $(map).innerText(),/一线光/);
 assert.equal(report.writes.some(m=>!['saveDraft','ensureStoryDirection'].includes(m)),false);
 assert.deepEqual((await s.call('readProduction',s.g.result)).draft,s.handoff.draft);
 pass(stage);
 }
 if(!idleOnly&&!directorOnly&&!process.argv.includes('--look-only')){
  const tested=await import('./film-map-creation.mjs');
  stage='一句灵感开始，写到分镜，选稿与重开';
  page=await browser.newPage({viewport:{width:1280,height:840}});page.setDefaultTimeout(6800);
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.route('**/*',async r=>{const url=r.request().url();if(!/^(blob:|data:)/.test(url)&&new URL(url).origin!==s.origin){report.remote.push(new URL(url).origin);return r.abort();}return r.continue();});
  await tested.tryCreation({page,s,report,pass,snap,moveToEnd});
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.remote,[]);
 }
 if(directorOnly||!process.argv.some(x=>['--idle-only','--look-only','--create-only'].includes(x))){
  stage='留灯 · 从照片结尾写到空椅子，八镜试映';
  const {tryDirector}=await import('./film-map-director.mjs');
  const input=process.argv.find(x=>x.startsWith('--stills='))?.slice(9);
  let stills;
  if(input){
   assert(resolve(input).startsWith(resolve('tmp/u2/creative-flow')+sep));
   stills=Array.from({length:8},(_,i)=>join(input,(i+1)+'.png'));
   report.stills=stills.map(hash);
  }
  page=await browser.newPage({viewport:{width:1440,height:920}});page.setDefaultTimeout(9100);
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.route('**/*',async r=>{const url=r.request().url();if(!/^(blob:|data:)/.test(url)&&new URL(url).origin!==s.origin){report.remote.push(new URL(url).origin);return r.abort();}return r.continue();});
  await tryDirector({page,s,report,pass,snap,stills});
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.remote,[]);
 }
 for(const path of bind)assert.equal(hash(path),report.source[path],path+' 在运行中变更');
 report.ok=true;
}catch(error){
 report.failure={stage,message:error.message};if(page){await snap('failure').catch(()=>{});writeFileSync(join(out,'page.txt'),await page.locator('body').innerText().catch(()=>''));}
 throw error;
}finally{
 try{await browser?.close();}finally{await s?.close();writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2));}
}
