import assert from 'node:assert/strict';

// The same short, two endings. The only fixture inputs are optional original
// PNG drawings. All writing, breakdown, editing and imports go through /studio.
export async function tryDirector({page,s,report,pass,snap,stills}){
 const rows=[],count=method=>rows.filter(m=>m===method).length;
 page.on('request',r=>{if(r.url().endsWith('/api/v1'))rows.push(r.postDataJSON().method);});
 const $=sel=>page.locator(sel),show=sel=>$(sel).first().waitFor({state:'visible'}),click=sel=>$(sel).first().click();
 const tab=id=>click('[data-film-tab="'+id+'"]'),esc=()=>page.keyboard.press('Escape');
 const btn=name=>page.getByRole('button',{name,exact:true}).first().click();
 const read=method=>page.waitForResponse(r=>r.url().endsWith('/api/v1')&&r.request().postDataJSON()?.method===method)
  .then(r=>r.json()).then(v=>{assert(v.ok,JSON.stringify(v.error));return v.result;});
 const editor='#studio-editor .ProseMirror',picture='[data-shot-focus] textarea[id^="production-description-"]';
 const saved=()=>page.waitForFunction(()=>document.querySelector('[data-production-status]')?.textContent==='已保存');
 const paste=async value=>{
  await $(editor).focus();await page.keyboard.press('ControlOrMeta+a');
  await $(editor).evaluate((n,text)=>{
   const data=new DataTransfer();data.setData('text/plain',text);
   n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  },value);
  await show('#studio-save-state[data-state="saved"]');
 };
 const start=['第一场 内景·老理发店 夜','照片被风掀起一角。小女孩坐得很高，两只脚悬在半空。父亲正在给她剪刘海。',
  '街对面，卷帘门从画面顶端落下，停在一半。','阿棠弯着腰，回头看了一眼。镜子里只有一把空椅子。'];
 const a=[...start,'她从镜框里抽出照片，塞进外套，拉下卷帘门。','街面上只剩一条细细的光。'].join('\n');
 const b=[...start,'柜门打开。她从最里面抽出一块窄木板，拇指抹过板沿。','木板搭上扶手。她把翘起来的那头往里挪了半寸。',
  '她按了按木板，试试稳不稳。停了两秒，又轻轻按了一下。','她伸手，拉了一下灯绳。镜子里的暖光熄了。','镜子里，空椅子高了一截。'].join('\n');
 const sound='木板轻响。静两秒。第二下，什么也听不见。';
 await page.goto(s.getLink('/studio?panel=overview'));await click('#studio-new-project');
 await $('#studio-field-name').fill('留灯');
 await $('#studio-field-idea').fill('父亲走后，阿棠最后一次替他关店。卷帘门落到一半，她看见镜子里那把空椅子，忽然又折回去。');
 const creation=read('createProject');await click('#studio-project-dialog-submit');
 const {projectId}=await creation;await show(editor);await paste(a);
 await click('.studio-editor-more>summary');await click('#studio-named-version');
 await $('#studio-version-name-dialog-input').fill('照片结尾');
 const first=read('retainVersion');await click('#studio-version-name-dialog-submit');const photo=await first;
 await show('#studio-retain-version:enabled');await paste(b);
 await click('#studio-draft-picker');await click('[data-film-version="'+photo.revisionId+'"]');await btn('并排比较');
 await show('.film-compare');await snap('ending-comparison');
 assert.match(await $('.film-compare').innerText(),/塞进外套/);assert.match(await $('.film-compare').innerText(),/按了按木板/);
 await esc();await esc();await show(editor);
 assert.equal(count('selectStoryRevision'),0);assert.equal(count('retainVersion'),1);
 await esc();await tab('characters');await btn('写人物');await show(editor);
 await paste('阿棠，三十一岁，离开这条街十年了。进店前在车里坐了很久。进来后，没有一刻闲着。她做事和父亲一个样，再稳也要多试一下。');
 await $('.studio-manuscript-name').hover();await click('.studio-rename-manuscript');await $('#studio-field-name').fill('阿棠');await click('#studio-file-name-dialog-submit');
 await page.waitForFunction(()=>document.querySelector('.module-header h2')?.textContent==='阿棠');
 await esc();await tab('shots');await show('[data-film-arrange]');
 const second=read('retainVersion'),view=read('previewProduction');await click('[data-film-arrange]');
 const wood=await second;assert.notEqual(wood.revisionId,photo.revisionId);
 const result=await view;assert.equal(result.draft.sources[0].revisionId,wood.revisionId);assert.equal(result.draft.shots.length,8);
 assert.equal(count('retainVersion'),2);await show(picture);
 await $('.focus-frame').nth(5).click();await $(picture).fill('特写。'+await $(picture).inputValue());
 await click('.shot-focus .production-add-cue');await $('.shot-focus-cue textarea').first().fill(sound);
 await $('.focus-frame').nth(7).click();await $(picture).fill('固定全景。'+await $(picture).inputValue());
 const saving=read('saveProduction');await click('#production-save');const stored=await saving;await saved();
 assert.equal(count('saveProduction'),1);
 const original=await s.call('readProduction',{projectId,handoffId:stored.handoffId,version:stored.version});
 assert.match(original.draft.shots[5].description,/^特写。她按了按木板/);
 assert.equal(original.draft.shots[5].cues[0].instruction,sound);
 assert.equal(original.draft.shots[7].description,'固定全景。镜子里，空椅子高了一截。');
 assert.equal(original.sources[0].revisionId,wood.revisionId);assert.deepEqual(original.draft.adaptations,[]);
 pass('《留灯》从照片写到木板，中途去写阿棠，回来按正在写的结尾排出八镜，加特写、声音与固定全景');
 const assertCards=async withImage=>{
  await show('.film-grid [data-film-shot]');
  if(withImage)await page.waitForFunction(()=>[...document.querySelectorAll('.film-grid img')].filter(im=>im.naturalWidth).length===8);
  const cards=await $('.film-grid [data-film-shot]').evaluateAll(nodes=>nodes.map(node=>{
   const no=node.querySelector('.film-number'),range=document.createRange();range.selectNodeContents(no);
   const label=node.querySelector('.film-frame-caption span'),frame=node.querySelector('.film-frame');
   const textBox=label.getBoundingClientRect(),plate=frame.getBoundingClientRect();
   return {number:no.textContent,lines:range.getClientRects().length,body:label.innerText,
    positions:node.querySelector('.film-frame-line')?.getClientRects().length??0,
    inside:textBox.top>=plate.top&&textBox.bottom<=plate.bottom+1,below:textBox.top>=plate.bottom-1};
  }));
  assert.equal(cards.length,8);
  for(const [i,card]of cards.entries()){
   assert.equal(card.number,String(i+1).padStart(2,'0'));assert.equal(card.lines,1,'镜号不折行');
   assert.equal(card.body,original.draft.shots[i].description);assert.equal(card.positions,0,'动作只出现一处');
   assert(withImage?card.below:card.inside,'文字随是否有画面排版 '+JSON.stringify(card));
  }
 };
 await esc();await tab('shots');await assertCards(false);await snap('shots-as-text');
 await page.setViewportSize({width:390,height:844});await assertCards(false);await snap('shots-as-text-phone');
 await page.setViewportSize({width:1440,height:920});
 await tab('sound');await show('.film-sound-row');
 assert.match(await $('.film-sound-row').innerText(),/静两秒/);await click('.film-sound-row button');
 await show('.shot-focus-cue textarea');assert.equal(await $('.shot-focus-cue textarea').first().inputValue(),sound);
 assert.match(await $('.shot-focus-name').innerText(),/第 6 镜/);
 if(stills){
  const pictures=original.plans[0].proposal.requirements.filter(r=>r.medium==='image');
  assert.equal(pictures.length,8);await esc();await tab('materials');
  await $('.film-asset-caption').first().click();await show('#media-review-import');
  for(const [i,path]of stills.entries()){
   if(!await $('#media-requirement').isVisible())await click('#media-change-shot');
   if(await $('#media-requirement').inputValue()!==pictures[i].requirementId)await $('#media-requirement').selectOption(pictures[i].requirementId);
   await click('#media-review-import');await $('#media-import-file').setInputFiles(path);
   await $('#media-import-description').fill(['旧照片','落闸','回望','取板','架好','试稳','拉灯','空椅'][i]);
   await $('#media-import-permission').fill('为《留灯》绘制的原画，限本地合成样片试用。');
   await show('#media-import-confirm:enabled');const importing=read('importMediaFile');await click('#media-import-confirm');await importing;
   await $('#media-import-dialog').waitFor({state:'hidden'});await show('#media-candidate-work .media-player img');
  }
  await snap('eighth-still');
  await esc();await tab('home');await show('.film-strip');
  assert.equal(await $('.film-strip [data-film-shot]').nth(7).getAttribute('aria-current'),'true','刚导入第八镜的画面，地图也应回到第八镜');
  await tab('materials');await click('[data-film-filter=image]');
  await page.waitForFunction(()=>document.querySelectorAll('.film-asset:not([hidden]) img').length===8);
  await page.evaluate(()=>Promise.all([...document.querySelectorAll('.film-asset img')].map(im=>im.decode())));
  await snap('stills');
  assert.equal(count('importMediaFile'),8);pass('八张原画逐镜预览并导入，仍保留为可选画面');
 }
 if(!stills)await esc();
 await tab('screening');await show('.film-strip');
 await $('.film-strip [data-film-shot]').nth(5).click();await show('[data-film-player]');
 if(stills)await show('[data-film-player] img');
 assert.match(await $('.film-player-notes').innerText(),/静两秒/);await snap('listen');
 await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
 assert.match(await $('.film-player-notes').innerText(),/空椅子高了一截/);await esc();await tab('shots');
 await $('.film-grid [data-film-shot]').nth(7).click();await show(picture);
 if(stills)await show('.shot-focus-stage img');
 assert.match(await $(picture).inputValue(),/^固定全景/);await snap('eighth-shot');
 await page.goto(s.getLink('/studio?panel=overview'));
 await click('.project-card[data-project-id="'+projectId+'"]');await show('[data-film-continue]');
 assert.match(await $('[data-film-continue]').innerText(),/第 8 镜/);
 if(stills)await page.waitForFunction(()=>[...document.querySelectorAll('.film-hero img,.film-strip img')].filter(n=>n.naturalWidth>0).length===9);
 if(stills)await page.evaluate(async()=>{
  await Promise.all([...document.querySelectorAll('.film-hero img,.film-strip img')].map(n=>n.decode()));
  await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
 });
 await show('.film-logline');await snap('film-home');await click('[data-film-continue]');await show(picture);
 assert.equal(await $(picture).inputValue(),original.draft.shots[7].description);
 assert.equal(count('reviseProduction'),0);assert.equal(count('selectStoryRevision'),0);
 assert(!rows.some(k=>/^(selectMedia|answerReview|approve|adopt|start|prepare|refresh.*Configuration)/.test(k)));
 pass('试映第六镜到最后一镜，从作品列表回来一键继续第八镜，没有代选素材或生成');

 // Try the old ending *after* shooting, with an unretained change at the desk.
 // The shot list must still refer to the earlier board ending, not either choice.
 await esc();await tab('script');await click('[data-film-write]');await show(editor);
 const lastTake=b.replace('她把翘起来的那头往里挪了半寸。','她把翘起来的那头往里挪了半寸。木板上还刻着她的小名。');
 const textOf=async()=> (await $(editor).innerText()).replace(/\s/gu,'');
 const compact=value=>value.replace(/\s/gu,'');
 assert.equal(await textOf(),compact(b));
 await paste(lastTake);assert.equal(await textOf(),compact(lastTake));
 const drafts=count('retainVersion');
 await click('#studio-draft-picker');await click('[data-film-version="'+photo.revisionId+'"]');
 await show('[data-film-use]');assert.equal(count('retainVersion'),drafts);
 const kept=read('retainVersion'),choosePhoto=read('selectStoryRevision');
 await click('[data-film-use]');const captured=await kept;await choosePhoto;await show(editor);
 assert.equal(await textOf(),compact(a));assert.equal(count('retainVersion'),drafts+1);
 await esc();await tab('shots');await show('.film-grid [data-film-shot]');
 assert.equal(await $('.film-grid [data-film-shot]').count(),8);
 assert.match(await $('#studio-film-map').innerText(),/这组分镜保留了当时的安排/);
 await assertCards(!!stills);
 await snap('shots-after-switch');
 await $('.film-grid [data-film-shot]').nth(7).click();await show(picture);
 assert.equal(await $(picture).inputValue(),original.draft.shots[7].description);
 await esc();await tab('script');await click('[data-film-versions]');
 const target='[data-film-version="'+captured.revisionId+'"]';await show(target);
 assert.match(await $(target).innerText(),/小名/);
 await click(target);await show('[data-film-use]');
 const chooseBoard=read('selectStoryRevision');await click('[data-film-use]');await chooseBoard;await show(editor);
 assert.equal(await textOf(),compact(lastTake));await page.reload();await show(editor);
 assert.equal(await textOf(),compact(lastTake));assert.equal(count('selectStoryRevision'),2);
 assert.equal(count('saveProduction'),1);assert.equal(count('reviseProduction'),0);assert.equal(count('previewProduction'),1);
 assert(!rows.some(k=>/^(selectMedia|answerReview|approve|adopt|start|prepare|refresh.*Configuration)/.test(k)));
 report.director=rows.filter(m=>!/^(read|list|inspect)/.test(m));
 pass('尝试旧结尾时八镜仍在，能按「小名」找回未手动留稿的木板结尾，重开后仍可继续写');
}
