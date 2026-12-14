import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {homedir} from 'node:os';
import {prepFixture} from '../../tests/visual-prep-support.mjs';
import {syntheticMediaRuntime} from '../../tests/media-service-fixture.mjs';
import {providers,dialogue} from '../../tests/shot-provider-support.mjs';
import {syntheticVideo} from '../../src/video-codec.mjs';
import {hash} from '../../src/contracts.mjs';
import {createServiceCredentialStore} from '../../src/service-credentials.mjs';
import {createServiceRegistry} from '../../src/service-registry.mjs';
import {syntheticPNG,opaquePNG} from '../../src/image-codec.mjs';
import {portraits,roomArt} from '../../tests/visual-prep-art.mjs';

const parent=resolve('tmp/u2/takes'),out=resolve(process.argv[2]??'.');
assert.equal(dirname(out),parent,'Use a fresh short directory inside tmp/u2/takes');
mkdirSync(parent,{recursive:true});mkdirSync(out);
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||join(homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const videos=new Map();
const connect=process.argv.includes('--connect');
const serviceRegistry=connect?createServiceRegistry({directory:join(out,'test-services'),
  credentialStore:createServiceCredentialStore({directory:join(out,'test-credentials')})}):undefined;
const plates=new Map(),variants=[];
const http=connect||process.argv.includes('--providers')?providers({serviceRegistry,speechBytes:dialogue(6),
  still:connect?index=>variants[index%variants.length]:null,footage:()=>{
  const {duration,ratio}=http.submissions.findLast(r=>r.url.endsWith('video-synthesis')).body.parameters;
  const width=ratio==='4:3'?640:480,key=duration+'/'+width;
  if(!videos.has(key))videos.set(key,syntheticVideo({width,height:480,fps:24,frameCount:duration*24}));
  return videos.get(key);
}}):null;
const hold=Promise.withResolvers();
const f=await prepFixture({parent,serviceRegistry,runtime:http?.runtime??(dir=>syntheticMediaRuntime(dir,{image:{hold:()=>hold.promise}}))});
let browser,page;
const report={checks:[],errors:[],remote:[],requests:[],faults:[]};
const check=s=>{report.checks.push(s);console.log(s);};
const png=n=>plates.get(n)??syntheticPNG(288,304,n);
try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--disable-background-networking']});
  page=await browser.newPage({viewport:{width:1440,height:940},colorScheme:'dark'});page.setDefaultTimeout(9500);
  if(connect){
    // Give the four thumbnails distinct silhouettes and a consistent cast so
    // that the gallery, close-ups and first/last frame choices are legible.
    const proof=await browser.newPage({viewport:{width:1056,height:1056}});
    async function plate(content,side=0){
      const view=side?'0 0 240 240':'0 0 320 240';
      await proof.setContent('<svg width="'+(side||640)+'" height="'+(side||480)+'" viewBox="'+view+'" xmlns="http://www.w3.org/2000/svg">'+content+'</svg>');
      return opaquePNG(await proof.locator('svg').screenshot());
    }
    const coat='#524971',alternateCoat='#b56e37';
    plates.set(2,await plate(portraits(coat,'#818296')));
    plates.set(15,await plate(portraits(alternateCoat,'#565470')));
    plates.set(90,await plate(roomArt));
    const letter='<rect width="320" height="240" fill="#27273e"/><path d="M0 212L320 40v96L0 236z" fill="#535573"/><g transform="translate(64 80) rotate(-9 90 55)"><rect y="9" width="184" height="102" rx="3" fill="#121522"/><rect width="184" height="102" rx="3" fill="#dcc9af"/><path d="M0 2l92 58 92-58" fill="#f3dfc7" stroke="#bd9379" stroke-width="2"/><circle cx="92" cy="58" r="12" fill="#8a4145"/></g>';
    plates.set(4,await plate(letter));plates.set(81,plates.get(4));
    for(const [x,y,scale,flip]of [[67,54,.83,false],[168,50,1.07,true],[94,-5,1.9,false],[152,101,.72,false]]){
      const figure=portraits(coat,'none');
      const pose='translate('+x+' '+y+') scale('+(flip?-scale:scale)+' '+scale+') translate(-160 0)';
      const light='<path d="M0 '+(y+102*scale)+'l240 -23v17l-240 26z" fill="#fae7cb" opacity=".41"/>';
      const shot='<g transform="translate(-40 0)">'+roomArt+'</g><rect width="240" height="240" fill="#121128" opacity=".51"/><g transform="'+pose+'">'+figure+'</g>'+light;
      variants.push(await plate(shot,1024));
    }
    await proof.close();
  }
  const alternate=png(15);
  await f.call('saveVisualPrepImage',{...f.saved,entityId:f.person.reference.objectId,commandId:randomUUID(),filename:'许宁雨衣.png',shotId:null,base64:alternate.toString('base64')});
  await f.call('saveVisualPrepImage',{...f.saved,entityId:f.person.reference.objectId,commandId:randomUUID(),filename:'许宁.png',shotId:null,base64:png(2).toString('base64')});
  const ui=f.link('/studio?project='+f.projectId),origin=new URL(ui).origin;
  page.on('pageerror',e=>report.errors.push(e.stack));
  page.on('response',async r=>{
    if(r.url().endsWith('/api/v1')){
      const m=r.request().postDataJSON()?.method;report.requests.push(m);
      const v=await r.json().catch(()=>null);if(v?.error)report.faults.push({method:m,code:v.error.code});
    }else if(r.status()>=400)report.faults.push({url:new URL(r.url()).pathname,status:r.status()});
  });
  let dropStart=false,droppedId,repeatId;
  await page.route('**/*',async r=>{
    const url=r.request().url();
    if(!/^(blob:|data:)/.test(url)&&new URL(url).origin!==origin){report.remote.push(new URL(url).origin);return r.abort();}
    if(url.endsWith('/api/v1')&&r.request().postDataJSON()?.method==='startShotTake'){
      const {commandId}=r.request().postDataJSON().input;
      if(dropStart){dropStart=false;droppedId=commandId;return r.abort('connectionfailed');}
      if(droppedId&&!repeatId)repeatId=commandId;
    }
    return r.continue();
  });
  const $=s=>page.locator(s),dialog=$('#studio-take'),phase=status=>$('#studio-take[data-phase="'+status+'"]').waitFor({state:'visible',timeout:status==='setup'?12000:75000});
  const click=s=>$(s).first().click(),btn=name=>dialog.getByRole('button',{name,exact:true}).click();
  const snap=name=>page.screenshot({path:join(out,name+'.png')});
  const close=async()=>{await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});};
  const narrow=async name=>{
    await page.setViewportSize({width:390,height:844});
    assert.ok(await dialog.evaluate(el=>[el,...el.querySelectorAll('.take-body,.take-foot')].every(e=>e.getBoundingClientRect().right<=innerWidth&&e.scrollWidth<=e.clientWidth+2)));
    await snap(name);await page.setViewportSize({width:1440,height:940});
  };
  await page.goto(ui);await $('body[data-status=ready]').waitFor();
  if(!await $('body').evaluate(b=>b.classList.contains('dark')))await click('#btn-theme-toggle');
  await click('[data-film-tab="shots"]');await $('.film-grid [data-film-shot]').nth(1).click();
  await click('#focus-take');await phase('setup');
  await page.waitForFunction(()=>document.querySelector('.take-photo img')?.naturalWidth>0);
  assert.equal(await $('.take-photo[aria-pressed=true]').count(),1);
  await btn('4 张');await btn('做到试映');
  await dialog.getByLabel('补充镜头要求').fill('只让投递口的一线月光照在脸上');
  if(connect){
    assert.match(await $('.take-budget').innerText(),/还没连接图片、视频、配音服务/);
    await btn('连接服务');await $('#settings-add').waitFor();
    for(const [provider,name]of [['openai','画面'],['bailian','声音与镜头']]){
      await click('#settings-add');await $('#settings-name').fill(name);
      await $('#settings-provider').selectOption(provider);
      if(provider==='bailian')await $('#settings-workspace').fill('synthetic-space');
      await $('#settings-key').fill('synthetic-'+provider+'-key');
      await click('#settings-save');await $('#settings-editor').waitFor({state:'detached'});
    }
    const profile=$('#settings-default-image');
    const id=await profile.locator('option').filter({hasText:'画面'}).getAttribute('value');
    await profile.selectOption(id);await click('#settings-default-image-save');
    await $('#settings-feedback').filter({hasText:'默认已保存'}).waitFor();
    await click('#settings-close');await dialog.getByRole('button',{name:'开始制作'}).waitFor();
    assert.equal(await dialog.getByLabel('补充镜头要求').inputValue(),'只让投递口的一线月光照在脸上');
    assert.equal(await $('.take-photo[aria-pressed=true]').count(),1);
    assert.equal(http.submissions.length,0);
    check('首次没有服务，原地添加两个合成账号并设置默认，回到第二镜保留要求和定妆照，未生成');
  }
  assert.match(await $('.take-budget').innerText(),/4 张图、1 段视频、1 句配音/);
  if(http){
    await dialog.getByLabel('导入本机图片').setInputFiles([81,90].map(n=>({name:'本机取景'+n+'.png',mimeType:'image/png',buffer:png(n)})));
    await $('.take-photo').nth(2).waitFor();
    await $('.take-photo').nth(1).click();
    assert.equal(await $('.take-photo[aria-pressed=true]').count(),2);
    await click('.take-camera summary');
    const seconds=dialog.getByLabel('每镜时长（秒）');
    await seconds.fill('31');assert.ok(await $('.take-start').isDisabled());
    await seconds.fill('4');await $('.take-camera select[aria-label="画幅"]').selectOption('4:3');
    assert.match(await $('.take-budget').innerText(),/视频共 4 秒/);
    assert.equal(http.submissions.length,0);
  }
  await page.waitForFunction(()=>[...document.querySelectorAll('.take-photo img')].every(n=>n.naturalWidth>0));
  await snap('01-direct');await narrow('02-narrow');
  await close();await click('#focus-take');await phase('setup');
  assert.equal(await dialog.getByLabel('补充镜头要求').inputValue(),'只让投递口的一线月光照在脸上');
  assert.match(await $('.take-budget').innerText(),/4 张图、1 段视频、1 句配音/);
  assert.equal(report.requests.filter(m=>m==='startShotTake').length,0);
  check('收起未开拍的分镜，回来仍保留拍法、补充要求和张数');
  check('从作品首页进入第二镜，沿用定妆照，选择四张构图和做到试映');
  if(http){
    dropStart=true;await click('.take-start');
    await page.getByText(/暂时没查到上次的制作记录/).waitFor();
    assert.equal(http.submissions.length,0);assert.ok(droppedId);
    await close();await click('#focus-take');await phase('setup');
    assert.equal(await $('.take-photo[aria-pressed=true]').count(),2);
    assert.equal(await dialog.getByLabel('补充镜头要求').inputValue(),'只让投递口的一线月光照在脸上');
  }
  await click('.take-start');
  if(!http){
    await phase('running');await close();await click('#studio-map-open');
    const home=$('.take-recent .take-history-link');
    await home.waitFor();assert.match(await home.innerText(),/正在出图.*第 2 镜.*只让投递口/);
    hold.resolve();
    await home.filter({hasText:'等你挑首帧'}).waitFor({timeout:22000});
    const lists=report.requests.filter(m=>m==='listShotTakes').length;
    await page.waitForTimeout(5400);
    assert.equal(report.requests.filter(m=>m==='listShotTakes').length,lists);
    await home.click();
    check('收起制作，作品首页显示第二镜与导演要求。出图结束后自动提示挑选，随后停止刷新');
  }
  await phase('picking');
  if(http){
    assert.equal(repeatId,droppedId);assert.equal(http.submissions.length,4);
    assert.ok(http.submissions.every(v=>v.body.images.length===2&&!v.body.prompt.includes('本机取景')));
    check('多选本机图片后只发勾选的两张，开拍前断线，沿用原请求继续');
  }
  assert.equal(await $('.take-choose').count(),4);
  await page.waitForFunction(()=>[...document.querySelectorAll('.take-variants img')].every(n=>n.naturalWidth>0));
  await snap('03-picking');
  await $('.take-enlarge').first().click();await $('.take-lightbox[open]').waitFor();
  await page.keyboard.press('ArrowRight');await page.getByText('构图 2 / 4',{exact:true}).waitFor();
  await page.keyboard.press('Escape');await $('.take-lightbox').waitFor({state:'detached'});await phase('picking');
  await close();
  if(http)await click('#studio-map-open');
  await $('.take-recent .take-history-link').waitFor();
  assert.match(await $('.take-recent').innerText(),/等你挑首帧.*第 2 镜.*只让投递口/);await click('.take-recent .take-history-link');await phase('picking');
  assert.equal(report.requests.filter(m=>m==='startShotTake').length,1);
  const reads=report.requests.filter(m=>m==='readShotTake').length;
  await page.waitForTimeout(2200);assert.equal(report.requests.filter(m=>m==='readShotTake').length,reads);
  check('挑图时收起再回来，四张都在，没有轮询或再次生成');
  await $('.take-choose').nth(2).click();await phase('complete');
  await click('.take-play');await page.waitForFunction(()=>document.querySelector('.take-stage video')?.currentTime>.05);
  if(http){
    assert.match(await dialog.innerText(),/停在最后一帧/);
    await page.waitForFunction(()=>{const v=document.querySelector('.take-stage video');return v?.paused&&v.currentTime>3.8;});
  }
  await snap('04-play');await page.getByText('播放完成',{exact:true}).waitFor({timeout:15000});
  const planRevisionIds=f.handoff.plans.map(p=>p.revisionId);
  const [made]=await f.call('listShotTakes',{planRevisionIds});
  assert.equal(made.picks[0].revisionId,made.steps[2].revisionId);
  assert.equal(made.calls,made.request.maxCalls);assert.equal(made.calls,6);
  const playback=await f.call('readShotScreening',{requestId:made.requestId,planId:made.cuts[0].planId});
  assert.equal(playback.sounds.length,1);assert.ok(playback.sounds[0].material);
  if(http){
    assert.match(http.submissions[0].body.prompt,/图1是「许宁」的定妆照/);
    assert.ok(!http.submissions[0].body.prompt.includes('许宁.png'));
    assert.equal(http.submissions.length,6);assert.equal(http.queries.length,1);
    const params=http.submissions[4].body.parameters;
    const imageSteps=made.steps.filter(s=>s.medium==='image');
    assert.equal(new Set(imageSteps.map(s=>s.contentHash)).size,4);
    const frame=http.submissions[4].body.input.media[0];
    assert.equal(frame.type,'first_frame');
    assert.equal(hash(Buffer.from(frame.url.split(',')[1],'base64')),imageSteps[2].contentHash);
    assert.equal(params.duration,4);assert.equal(params.ratio,'4:3');
    assert.equal(playback.durationTicks,6000000);assert.equal(playback.clips[0].holdTicks,2000000);
    check('正式服务适配器全程走本机传输，四秒、4:3、对白与选中的第三张一致');
  }
  check('点第三张继续，实际播放视频与声音，试映结束');
  await close();await click('[data-film-tab="screening"]');
  await click('.take-history-link');await phase('complete');await click('.take-play');
  await page.waitForFunction(()=>document.querySelector('.take-stage video')?.currentTime>.05);
  await close();check('从试映页直接重看，沿用原来的剪辑');
  await click('[data-film-tab="shots"]');await $('.film-grid [data-film-shot]').nth(1).click();await click('#focus-take');
  await phase('complete');await btn('再做一版');await btn('做视频');
  await dialog.getByLabel('怎么拍').selectOption('frames');
  await click('.take-photo');await $('.take-frame-pick').nth(1).click();
  await dialog.getByLabel('导入本机图片').setInputFiles({name:'信封.png',mimeType:'image/png',buffer:png(4)});
  await $('.take-frame-pick img').nth(1).waitFor();
  await snap('05-frames');await click('.take-start');await phase('complete');
  const [frames]=await f.call('listShotTakes',{planRevisionIds});
  assert.equal(frames.calls,1);assert.equal(frames.request.mode,'frames');
  assert.ok(frames.request.shots[0].firstFrame.imageId&&frames.request.shots[0].lastFrame.revisionId);
  await close();check('用定妆照做首帧、本机图做尾帧，只生成一段视频');
  await click('#focus-all');
  const box=i=>page.getByRole('checkbox',{name:'选择镜头 '+i,exact:true});
  await box(1).check();await box(3).check();
  await click('#production-take-group');await phase('setup');
  assert.deepEqual(await $('.take-strip .take-pill').allTextContents(),['第 1 镜','第 3 镜']);
  await btn('4 张');await btn('做到试映');
  assert.match(await $('.take-budget').innerText(),/8 张图、2 段视频 · 最多调用 10 次/);
  await btn('第 3 镜');
  await dialog.getByLabel('补充镜头要求').fill('让信封贴着地面滑过');
  await btn('第 1 镜');assert.equal(await dialog.getByLabel('补充镜头要求').inputValue(),'');
  await btn('第 3 镜');assert.equal(await dialog.getByLabel('补充镜头要求').inputValue(),'让信封贴着地面滑过');
  await dialog.getByLabel('怎么拍').selectOption('text');
  assert.match(await $('.take-budget').innerText(),/2 段视频 · 最多调用 2 次/);
  assert.equal(await $('.take-photo').count(),0);
  await close();
  assert.equal(report.requests.filter(m=>m==='startShotTake').length,2);
  await box(1).uncheck();await box(3).uncheck();
  check('只选第一与第三镜，逐镜要求互相独立，八图两段视频不包含第二镜的对白，切到纯文字只留两次');
  await click('#production-take-group');await phase('setup');
  await btn('做到试映');await btn('自动选第一张');await snap('06-group');await click('.take-start');await phase('complete');
  const [group]=await f.call('listShotTakes',{planRevisionIds});
  assert.equal(group.request.shots.length,f.handoff.shots.length);assert.ok(group.picks.every(p=>p.origin==='automatic'));
  await click('.take-play');await page.getByText('播放完成',{exact:true}).waitFor({timeout:35000});
  const player=await $('.take-stage video').first().elementHandle();
  const cutReads=report.requests.filter(m=>m==='readShotScreening').length;
  await click('.take-options summary');await $('.take-gallery .take-pill').nth(1).click();
  assert.match(await $('.take-gallery .take-line').innerText(),/第 2 镜/);
  assert.ok(await $('.take-gallery').isVisible());
  assert.ok(await player.evaluate(el=>el.isConnected));
  assert.equal(report.requests.filter(m=>m==='readShotScreening').length,cutReads);
  const visibleShot=()=>$('.take-stage video').evaluateAll(videos=>videos.flatMap((v,i)=>v.getClientRects().length?[i]:[]));
  assert.deepEqual(await visibleShot(),[group.request.shots.length-1]);
  await click('.take-play');
  await page.waitForFunction(()=>{const v=document.querySelector('.take-stage video');return v&&!v.paused&&v.currentTime>.05;});
  assert.deepEqual(await visibleShot(),[0]);
  await $('.take-gallery .take-pill').nth(2).click();
  assert.match(await $('.take-gallery .take-line').innerText(),/第 3 镜/);
  assert.ok(await player.evaluate(el=>el.isConnected&&!el.paused));
  assert.equal(report.requests.filter(m=>m==='readShotScreening').length,cutReads);
  await close();check('整组分镜自动选图，播完从第一镜重看。翻看素材时试映继续播放');
  await click('#studio-map-open');await click('[data-film-tab="shots"]');
  await $('.film-grid [data-film-shot]').nth(2).click();await click('#focus-take');await phase('setup');
  const selected=$('.take-photo[aria-pressed=true]');
  for(let n=await selected.count();n>0;n--)await selected.first().click();
  await click('.take-library summary');
  const alternatePhoto=dialog.getByRole('button',{name:/许宁雨衣/});
  await alternatePhoto.locator('img').waitFor();
  await alternatePhoto.click();await btn('4 张');
  await page.waitForFunction(()=>document.querySelector('.take-photo[aria-pressed=true] img')?.naturalWidth>0);
  await snap('07-third');
  const before=http?.submissions.length;
  await btn('生成 4 张图');await phase('complete');
  const [third]=await f.call('listShotTakes',{planRevisionIds});
  assert.equal(third.calls,4);assert.equal(third.request.goal,'images');
  const unchanged=await f.call('readVisualPrep',f.saved);
  assert.equal(unchanged.entities.find(e=>e.name==='许宁').mainImage.contentHash,hash(png(2)));
  assert.equal(third.request.shots[0].shotId,unchanged.shots[2].shotId);
  assert.deepEqual(third.request.shots[0].references.map(r=>r.contentHash),[hash(alternate)]);
  if(http){
    const calls=http.submissions.slice(before);
    assert.equal(calls.length,4);
    for(const {body}of calls){
      assert.equal(body.images.length,1);assert.ok(!body.prompt.includes('许宁雨衣'));
      assert.equal(hash(Buffer.from(body.images[0].image_url.split(',')[1],'base64')),hash(alternate));
    }
  }
  await close();check('第三镜借用许宁的另一套定妆照，连出四张构图，不更换全片造型');
  await click('#studio-map-open');await click('[data-film-tab="materials"]');
  await $('.film-open-image').nth(1).click();await click('#media-take-frame');await phase('setup');
  assert.equal(await dialog.getByLabel('怎么拍').inputValue(),'frames');
  assert.equal(await $('.take-frame-pick img').count(),1);
  await close();await click('#media-redo');await phase('setup');
  await dialog.getByLabel('每镜张数').fill('5');
  assert.match(await $('.take-budget').innerText(),/5 张图/);
  await close();check('素材页直接用正在看的图作首帧，也可以自定出图张数');
  const second=await f.invoke('createProject',{commandId:randomUUID(),name:'过桥',idea:'最后一班车',format:'short',episodeName:null,targetName:'过桥 · 剧本',purpose:'script'});
  await f.connect();
  await f.invoke('saveRevision',{projectId:second.projectId,commandId:randomUUID(),objectId:second.targetId,expectedHead:null,text:'# 过桥\n\n第一场 外景·桥面 夜\n△ 末班车穿过桥面。'});
  await page.goto(f.link('/studio?project='+second.projectId));await click('[data-film-tab="screening"]');
  await click('[data-film-take]');await phase('setup');
  assert.equal(await $('.take-tab[aria-pressed=true]').first().innerText(),'做到试映');
  assert.equal(report.requests.filter(m=>m==='startShotTake').length,4,'整理新分镜和打开试映窗口没有外发');
  await click('.take-start');await phase('complete');await click('.take-play');
  await page.getByText('播放完成',{exact:true}).waitFor({timeout:15000});
  await close();check('只有剧本时，从试映页排镜并开拍，一次开始走到可播放的试映');
  if(http)assert.equal(http.submissions.length,23);
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.remote,[]);assert.deepEqual(report.faults,[]);
}catch(e){
  if(page){await page.screenshot({path:join(out,'failure.png')}).catch(()=>{});console.error((await page.locator('body').innerText()).slice(-650));}
  console.error(report.errors.slice(-2),report.faults.slice(-3));throw e;
}finally{
  hold.resolve();
  if(browser)await browser.close();await f.close();
  writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2));
}
