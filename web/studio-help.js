// The product instructions have one source. Opening them has no application,
// document, configuration or model port and never navigates the workspace.
export const studioInstructions={
 introduction:'点顶栏的「作品首页」看全片，点「导航地图」找文稿、翻旧稿。创作时按 Esc 临时回看作品，再按一次就能接着做。',
 manual:[
  {title:'先记下你想拍的',text:['在「我的作品」点「＋ 新建作品」，写一句话、一幅画面或一种声音，点「开始创作」。片名可以以后再想。点左上角片名，在「项目文件」里点「改片名」。默认从短片剧本开始，想先写大纲或设定，就展开「从其他文稿开始」。','做连载时选「连载」，从第一集开始。点左上角的片名打开「项目文件」，可加分集、加文稿，或导入 MD、TXT 和 DOCX。']},
  {title:'从全片走到一处细节',text:['在「作品首页」左边切换故事、人物、场景、剧本、分镜、声音、素材和试映，右边可以读、看、听。想写人物小传，点「人物」里的「写人物」。还没排镜头，也可以从「声音」记下一个想法。','临时看看不必保存。点「回到创作」或按 Esc 回到原处。正在比较旧稿或试映时，第一次 Esc 先结束比较或试映。']},
  {title:'找一篇文稿，翻回以前的版本',text:['在「导航地图」的「全部文稿」里搜文稿名或分集。点「打开文稿」直接看当前内容。要看以前写过什么，点卡片上的「历史版本」，再点稿名。','打开旧稿后，可以「比较两稿」或「从这稿另写」。另写会保留原稿。想让整部作品多一种可能，点「试试新走向」，两边可以分开写。']},
  {title:'写剧本，试两个结尾',text:['正文会自动保存。想留下这一稿，点「留一稿」。想叫它「照片结尾」，也可以在文稿的更多操作中点「给新稿起名并保存」。','点剧本标题旁的稿名或「正在写」，就能翻看以前的稿子。点「并排比较」看哪里变了。要试试另一个结尾，就点「从这稿另写」。手上刚写的内容也会留下来。']},
  {title:'把眼前的剧本排成镜头',text:['在「作品首页」点「分镜」里的「按这稿排分镜」。映间会为手上的新内容留稿，在本机按剧本分行排出镜头，不调用模型。已有分镜时，也可以从「剧本」点「另排一组分镜」。','想只排几场戏或几集，打开整组分镜，从「更多操作」选择「从剧本整理分镜」，再选剧本和连续片段。剧本在别的栏目时，可以先在「项目文件」里用「整理」改类型和所属分集。']},
  {title:'给这一镜加动作和声音',text:['点一镜直接改画面。比如在原句前加「固定全景。」或「特写。」。点「＋ 加声音」，写下什么时候响，什么时候停。点「保存分镜」留下这一组修改。','需要拆镜、合镜、调顺序或检查对白时，点「整组分镜」。如果改了情节，请写下这样拍的原因。「检查」里的「查看出错原文」会带你回到对应的那句。']},
  {title:'回看改动',text:['整组分镜可以从「更多操作」看「历史版本」。在「检查」中改了剧本原文，回到制作检查后，还要决定是否重选剧本或片段。早先排好的分镜会保留原来的剧本。','未保存的分镜可以暂时放着，换页看看再回来。关闭窗口前请先保存分镜。审阅时从「审阅与采用」进入，保存不等于批准或正式采用。']},
  {title:'为镜头挑选素材',text:['在「作品首页」点「素材」，打开某一镜的画面或声音。可以导入 PNG 图片，音乐、音效和环境声支持 PCM WAV。暂不支持在这里导入任意视频或对白录音。','新导入的画面会直接打开。多份素材可以并排看，再决定要不要「本次选用」。需要换镜头就点「换一镜」，要看另一稿分镜可以展开「更多」。']},
  {title:'从哪一镜开始看都行',text:['在「作品首页」点「试映」。点「从头看分镜」可以按顺序看画面和分镜文字，左右方向键随时停下来前后看。','做好试映后，点「可以试映了」再点「播放试映」，就能连起来看视频、听配音。「在剪辑里打开」还能继续调时长、换素材。试映保留在作品里，暂不导出影片。']},
 ],
 automatic:[
  {title:'把正在写的内容带给助手',text:['在创作页点「问助手」，从「＋ 资料」点「带上正在写的内容」。新写的内容会留一稿，供这次引用。添加资料不会把它发出去。','需要其他参考时，也可以找以前写好的大纲和设定。发消息前，先看一眼要用到哪些资料。']},
  {title:'先讨论方向，再决定是否写进作品',text:['在「问助手」里点「历史」，没连上模型也能翻看之前的讨论。想发新消息，再通过账号与模型按钮选好本次配置，输入问题并发送。回复可「复制回复」「存为笔记」或「成为作品依据」；后者会先让你预览确认，再保存成作品资料。只讨论不会自动改稿。','「以此继续」只选中这条回复，供下一次讨论参考，不会自动发消息。笔记要用于写作，需明确「加入创意资料」并在创作安排中选用，不会因为保存了笔记就自动读取整个目录。']},
  {title:'安排这次要拿到什么',text:['点助手中的「本次创作」→「组织一次创作」，填写“这次想写成什么”，选择「参考哪份已保存的稿」、希望拿到的成果以及分集范围。已有稿可在“已有稿继续用，或重新写”里逐项选择；选用已有稿会跳过对应写作。','点「保存本次安排」只保存安排，还没开始生成。短片不用建分集。连载请核对这次要写哪些集。']},
  {title:'核对账号、范围和次数，再开始',text:['点「开始连续写作」，核对账号、模型、本次要写的内容和「本次最多生成次数」，再点「确认并开始写」。调用会使用所选账号的额度。次数上限只限制调用次数，费用以实际服务计价为准。','运行中可离开当前页面，回「本次创作」点「查看写作进度」。不确定结果时先查看和核对原任务，不要反复新建同样的安排或重新开始整套内容。']},
  {title:'阅读成果，或接手其中一份稿',text:['完成后点「阅读本次成果」；有多份成果时，逐份点「查看这份成果」。读完可「返回本次安排」，继续查看范围和进度。','要自己改，在本次创作里找到那份稿，展开「人工修改与继续写」→「我来接手」，再「打开文稿 / 继续人工写」。改好并留稿后，用「选用已保存的稿件」明确使用哪份稿；需要助手接着写，再点「从这份稿继续写」核对新范围和次数。遇到错误，先按当前任务提供的核对、继续入口处理，已成功的内容会保留。']},
  {title:'请助手排分镜',text:['从「作品首页」的「分镜」打开整组分镜，点「生成分镜方案」。按提示确定剧本或片段、创作要求、账号、模型和调用上限。点「确认并开始生成」才会调用模型。生成的是镜头与声音安排，后面还可以改。','在「更多操作」里的「生成记录」看进度或停止。完成后可以打开「检查」。如果打算自己排，选「按这稿排分镜」就好。']},
  {title:'给一镜试几种构图',text:['在「分镜」点开这一镜，在画面下点「做这一镜」。勾选要带上的定妆照或场景图。想临时换造型，展开「从定妆照和场景图里选」。也可以从本机或这一镜的素材里选图。选「只出图」，点几张或直接填张数。','想把它拍成视频，可以先出构图，也能直接指定首帧和尾帧。用「直接用参考图拍」可以给视频提供人物或场景参考。选图片和导入图片都不会调用生成服务。']},
  {title:'把几镜交给助手，做到试映',text:['打开整组分镜，勾选几镜后点「做选中的镜头」，也可以点「做整组分镜」。选「做到试映」，有台词时可以加配音。先看清使用的服务、图片和最多调用几次，再点「开始制作」。实际费用由服务计价。','想亲自定构图就选「我来挑首帧」。每镜选好一张，映间会接着做视频、配音和剪辑。「自动选第一张」会一路做到试映。随时可以收起窗口或停止后续制作，已发出的调用仍可能计费。打开「作品首页」可以接着挑图或回看试映。自动选用不会替你批准或正式采用。']},
 ],
 common:[
  {title:'笔记到底存在哪里？',text:['顶栏「创作笔记」中选择保存位置。选“新建「工作台笔记」子目录作为笔记总目录”时：例如选 /我的笔记，最后总目录是 /我的笔记/工作台笔记。选“使用所选文件夹作为笔记总目录”时：最后总目录就是 /我的笔记，不再加一层。','总目录内仍按作品分类，也可存「随手灵感」。确认前看最终总目录和文件示例；保存后看实际文件路径，同名文件可能另编号。笔记不会自动成为写作材料，需另行明确加入作品资料并选用。']},
  {title:'为什么新稿没有改变旧分镜？',text:['每组镜头都留着当时用的剧本和片段。想看新写法拍出来有什么不同，从「作品首页」的「剧本」里点「另排一组分镜」。原来的那组也会留下。']},
  {title:'为什么提示不分集或多集冲突？',text:['检查的是这篇剧本实际放在哪一集、所选原文写了哪些集。作品已有分集，不代表全片共用的文稿也已放到其中一集。可用「整理」更改所在分集；一篇写了多集时，要分别保存各集稿件，建立一个分集不会自动拆稿。标题写错则修改标题，再保存版本、重选剧本。']},
  {title:'自己排镜头和请助手排有什么区别？',text:['「按这稿排分镜」在本机按剧本内容整理，不调用模型。「生成分镜方案」让助手在你确认的范围内设计分镜，会调用模型。两种方式都可以接着手动改。']},
  {title:'保存、本次选用、批准、正式采用',text:['保存会留下当前稿。「本次选用」决定这次创作用哪份稿或哪份素材。「批准」记录你审阅后的认可。「正式采用」把这一版定为正式使用的版本。仅仅看一眼、听一遍或比较两份素材，都不会替你做决定。']},
  {title:'看不懂或操作没完成时',text:['先留住当前输入，记录所在页、对应稿件或方案、操作和提示文字；可以选中文字复制反馈。需要核对的任务先用原页面的核对、继续入口，不反复新开任务。如果是缺少素材或服务，按页面说明补齐，再回来继续。']},
 ],
};

const node=(tag,text,attributes={})=>{const n=document.createElement(tag);if(text)n.textContent=text;for(const [key,value]of Object.entries(attributes))n.setAttribute(key,value);return n;};
export function openStudioHelp({opener}={}){
 const existing=document.getElementById('studio-help-dialog');if(existing){existing.querySelector('[aria-selected=true]')?.focus();return;}
 const previous=document.activeElement,dialog=node('dialog',null,{id:'studio-help-dialog',class:'studio-dialog studio-help-dialog','aria-labelledby':'studio-help-title'}),header=node('header'),title=node('h2','操作说明',{id:'studio-help-title'}),close=node('button','关闭',{id:'studio-help-close',type:'button',class:'btn btn-secondary'}),tabs=node('div',null,{role:'tablist','aria-label':'操作说明版本',class:'studio-help-tabs'}),body=node('div',null,{id:'studio-help-body',class:'studio-help-body',tabindex:'0'}),panels=[];
 const finish=()=>{dialog.close();dialog.remove();opener?.setAttribute('aria-expanded','false');if(previous?.isConnected)previous.focus({preventScroll:true});};close.onclick=finish;dialog.oncancel=e=>{e.preventDefault();finish();};dialog.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();finish();}else if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s')e.preventDefault();};
 header.append(title,close);dialog.append(header,node('p',studioInstructions.introduction,{class:'studio-help-intro'}),tabs,body);
 function select(key){for(const p of panels){const selected=p.key===key;p.panel.hidden=!selected;p.tab.setAttribute('aria-selected',String(selected));p.tab.tabIndex=selected?0:-1;}body.scrollTop=0;}
 function entries(parent,items,ordered){const list=node(ordered?'ol':'div',null,{class:'studio-help-steps'});for(const item of items){const section=node(ordered?'li':'section');section.append(node('h3',item.title));for(const text of item.text)section.append(node('p',text));list.append(section);}parent.append(list);}
 for(const [key,label,items]of [['manual','手动版',studioInstructions.manual],['automatic','自动版',studioInstructions.automatic]]){const tab=node('button',label,{id:'studio-help-tab-'+key,type:'button',role:'tab','aria-controls':'studio-help-'+key}),panel=node('section',null,{id:'studio-help-'+key,role:'tabpanel','aria-labelledby':tab.id});tab.onclick=()=>select(key);tab.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?'manual':e.key==='End'?'automatic':key==='manual'?'automatic':'manual';select(next);panels.find(p=>p.key===next).tab.focus();}};entries(panel,items,true);panels.push({key,tab,panel});tabs.append(tab);body.append(panel);}
 const common=node('section',null,{id:'studio-help-common'});common.append(node('h2','两种方式都会遇到的问题'));entries(common,studioInstructions.common,false);body.append(common);select('manual');document.body.append(dialog);opener?.setAttribute('aria-expanded','true');dialog.showModal();close.focus();
}
