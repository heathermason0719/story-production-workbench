// Real browser actions shared by the existing U2 gates after the UX rebuild.
export async function saveVersion(page,name){
  await page.click('#studio-retain-version');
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
  if(await page.evaluate('document.querySelector('+JSON.stringify('#'+panelIds[name])+').hidden'))await page.click('#assistant-'+name+'-toggle');
  await page.wait('!document.querySelector('+JSON.stringify('#'+panelIds[name])+').hidden');
}
export async function closeAssistantPanel(page,name){
  if(!await page.evaluate('document.querySelector('+JSON.stringify('#'+panelIds[name])+').hidden'))await page.click('[data-close-panel="'+name+'"]');
}
