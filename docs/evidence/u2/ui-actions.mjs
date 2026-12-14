// Real browser actions shared by the existing U2 gates after the UX rebuild.
export async function fillStudioEditor(page,text){
  if(await page.evaluate("document.querySelector('#studio-editor').tagName==='TEXTAREA'"))return page.fill('#studio-editor',text);
  await page.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
  await page.evaluate("document.querySelector('#studio-editor .tiptap').focus()");
  await page.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',modifiers:4,windowsVirtualKeyCode:65,nativeVirtualKeyCode:65});
  await page.cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',modifiers:4,windowsVirtualKeyCode:65,nativeVirtualKeyCode:65});
  await page.evaluate(`(()=>{const e=document.querySelector('#studio-editor .tiptap');const data=new DataTransfer();data.setData('text/plain',${JSON.stringify(text)});e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));})()`);
}
export async function openNamedVersion(page){
  if(await page.evaluate("!!document.getElementById('studio-named-version')")){
    if(!await page.evaluate("document.querySelector('.studio-editor-more').open"))await page.click('.studio-editor-more>summary');
    await page.click('#studio-named-version');
  }else await page.click('#studio-retain-version');
}
export async function saveVersion(page,name){
  if(name)await openNamedVersion(page);else await page.click('#studio-retain-version');
  await page.wait("!!document.querySelector('#studio-version-name-dialog')?.open || !document.querySelector('#studio-retain-version')?.disabled");
  if(await page.evaluate("!!document.querySelector('#studio-version-name-dialog')?.open")){
    if(name)await page.fill('#studio-version-name-dialog-input',name);
    await page.click('#studio-version-name-dialog-submit');
  }
}
export async function forkVersion(page,name='另一种合成写法'){
  await page.click('#studio-fork-version');await page.wait("!!document.querySelector('#studio-fork-dialog')?.open");
  await page.fill('#studio-fork-dialog-input',name);await page.click('#studio-fork-dialog-submit');
}
const panelIds={configuration:'assistant-configuration',materials:'assistant-materials-details',history:'assistant-history'};
export async function openAssistantPanel(page,name){
  if(await page.evaluate("document.querySelector('#studio-columns')?.classList.contains('studio-columns-agent-hidden')"))await page.click('#toggle-agent');
  if(await page.evaluate('document.querySelector('+JSON.stringify('#'+panelIds[name])+').hidden'))await page.click('#assistant-'+name+'-toggle');
  await page.wait('!document.querySelector('+JSON.stringify('#'+panelIds[name])+').hidden');
}
export async function closeAssistantPanel(page,name){
  if(!await page.evaluate('document.querySelector('+JSON.stringify('#'+panelIds[name])+').hidden'))await page.click('[data-close-panel="'+name+'"]');
}
