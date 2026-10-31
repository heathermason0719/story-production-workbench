// The product instructions have one source. Opening them has no application,
// document, configuration or model port and never navigates the workspace.
export const studioInstructions={
 introduction:'手动版由你写稿、整理镜头；自动版让 Agent 在你确认的范围内写作或生成分镜。两种方式可以随时交替，你也可以接手修改。当前可以完成写作、制作方案与素材准备，再用现有看片页检查播放；看片不等于已经导出成片。',
 manual:[
  {title:'建立作品和分集',text:['在作品选择页点「＋ 新建作品」，选择「短片 · 不分集」或「连载 · 先写局部」，填写故事想法、第一份文稿的名称和文稿类型。名称随你起；类型决定文稿放在哪个栏目、能用于哪一步。保存只建立作品和文稿，不调用模型。','做多集故事时，用左侧「＋ 分集」建立需要的分集，再用「＋ 文稿」把每集剧本建在对应分集。已有文稿可用「整理」更改类型和所在分集。']},
  {title:'写稿或导入，留下可以回看的版本',text:['在文稿中切到「编辑」写正文，草稿会自动保存；「已自动保存」表示这次输入已存下。写到一个阶段，点「保存版本」并给这一稿起名，以后可「查看版本」或「比较 / 审阅」。','已有文件可点左侧「导入」，选择 MD、TXT 或 DOCX，检查预览、文稿类型和所属分集，再点「导入为新文稿」。它另建文稿并保存草稿，不替换当前稿，也不会自动保存版本。']},
  {title:'把要制作的内容准备成剧本',text:['想法、大纲和人物设定可以分开存放。准备制作时，要选文稿类型为「剧本 / 台词 / 文字分镜」的稿，并先「保存版本」。仅把名称改成“剧本”，不会改变文稿类型；放错类型时用左侧「整理」调整。','每集剧本放到对应分集。一篇原文写了多集时，先把各集内容分别保存成文稿；建立一个分集不会自动拆开整篇稿。']},
  {title:'本地整理镜头和声音',text:['进入顶部「影视制作」→「本地整理」，选择剧本的保存版本，再选「整篇剧本」或「选择连续片段」。确认后得到可编辑的镜头、声音和素材需求；本地整理不调用模型，整理效果需要你检查。','在「镜头与声音」中展开镜头，可修改画面、声音和素材需求。已有拆分、合并、移回原文和恢复为镜头操作；拆分按可选原文行进行，合并只处理同一场内相邻、可连续合并的镜头。']},
  {title:'按检查结果处理问题',text:['点「检查」看具体稿件、保存版本、行号和原因。「查看出错原文」打开检查时使用的那一稿；要改正文，切到「编辑」，修改并「保存版本」，再「返回制作检查」→「重选剧本或片段」。旧方案不会自动换成新稿。','分集冲突按提示建立分集或更改文稿所在分集；如果是标题写错，就改原稿。容量超限时看镜头、声音、待制作素材哪一项超过上限，可缩小片段或调整可合并镜头，再重新检查；合镜不一定减少声音或素材项目。']},
  {title:'保存制作方案，需要时再审阅',text:['修改并检查后，点「保存制作方案」。它留下这次镜头与声音的保存版本，不代表已经批准或正式采用；之后可从「历史版本」回看。','写作、本地整理和当前媒体准备可以按你明确选用的保存稿继续，不要求先把所有文字稿逐份正式采用。独立审阅用「审阅与采用」；现有看片页还会按所选播放方式检查方案、素材与采用状态。']},
  {title:'准备、查看和选用素材',text:['在「影视制作」的「媒体准备」中选择方案版本、镜头或声音需求，可导入支持的本地文件，或用已配置且可用的服务生成。当前本地导入支持 PNG，以及音乐、音效、环境声的 PCM WAV；不支持任意本地视频或对白录音直接导入。','点「打开素材审阅」或顶部「素材」查看候选，可预览、比较后明确「本次选用」，再「回到原镜头与声音」。缩略图和本次选用都不等于批准或正式采用。没有可用服务时，先导入支持的文件或到「服务设置」配置，不会自动模拟生成成功。']},
  {title:'进入现有看片页检查播放',text:['点顶部「看片」→「进入现有看片页 ↗」。在该页选择视听方案、保存版本、镜头范围和实际素材，点「保存新计划」建立看片计划；已有计划可直接选择所看版本。缺计划或缺素材时先回制作补齐，系统不会自动补镜头或声音。','先选「候选 / 旧基线预览」，点「读取准确素材」，没有阻断后再点「从头连续播放」；正式看片须满足该页的正式采用要求。这里用于连续播放与检查，当前没有工作台内成片导出或 FCPX 交接按钮。']},
 ],
 automatic:[
  {title:'准备作品和已保存的参考稿',text:['先建立作品，把故事想法、大纲、设定或参考内容保存成文稿版本。已有人工成果可以继续用，不必全部重写。做分集故事时先建分集，每集剧本放在对应分集。','还没有参考稿时，可在稍后的创作安排中点「先写一个想法作为参考」，预览确认后保存；没有保存的输入不会自动成为创作依据。']},
  {title:'先讨论方向，再决定是否写进作品',text:['在右侧「创作助手」选「讨论」，通过账号与模型按钮选择本次配置，再输入问题并发送。回复可「复制回复」「存为笔记」或「成为作品依据」；后者会先让你预览确认，再保存成作品资料。只讨论不会自动改稿。','「以此继续」只选中这条回复，供下一次讨论参考，不会自动发消息。笔记要用于写作，需明确「加入创意资料」并在创作安排中选用，不会因为保存了笔记就自动读取整个目录。']},
  {title:'安排这次要拿到什么',text:['点助手中的「本次创作」→「组织一次创作」，填写“这次想写成什么”，选择「参考哪份已保存的稿」、希望拿到的成果以及分集范围。已有稿可在“已有稿继续用，或重新写”里逐项选择；选用已有稿会跳过对应写作。','点「保存本次安排」只保存安排，还没开始生成。短片不需要建立占位分集；分集作品请核对这次要写哪些集。']},
  {title:'核对账号、范围和次数，再开始',text:['点「开始连续写作」，核对账号、模型、本次要写的内容和「本次最多生成次数」，再点「确认并开始写」。真实调用使用你所选账号的可用额度；次数上限不是金额预算，也不保证必定写完或达到某种质量。','运行中可离开当前页面，回「本次创作」点「查看写作进度」。不确定结果时先查看和核对原任务，不要反复新建同样的安排或重新开始整套内容。']},
  {title:'阅读成果，或接手其中一份稿',text:['完成后点「阅读本次成果」；有多份成果时，逐份点「查看这份成果」。读完可「返回本次安排」，继续查看范围和进度。','要自己改，在本次创作里找到那份稿，展开「人工修改与继续写」→「我来接手」，再「打开文稿 / 继续人工写」。改好并保存版本后，用「选用已保存的稿件」明确使用哪份稿；需要 Agent 接着写，再点「从这份稿继续写」核对新范围和次数。遇到错误，先按当前任务提供的核对、继续入口处理，已成功的内容会保留。']},
  {title:'让 Agent 生成分镜方案',text:['进入「影视制作」→「生成分镜方案」，选已保存剧本或已有创作成果，明确整稿或片段、创作要求、账号模型及本次调用上限，再点「确认并开始生成」。得到的是可修改的镜头与声音方案，不是已生成的视频。','在「生成记录」查看进度、核对或停止。结果完成后按「检查」逐条处理问题，方法与手动版相同。自动选用成果不表示你已经批准；只需人工起步时改用「本地整理」，它不调用模型。']},
  {title:'按需求生成和挑选素材',text:['先在顶栏「服务设置」配置实际可用的服务。当前已接入 OpenAI 和百炼的图片生成；Key 由你在设置页填写，不要放进聊天或剧本。视频和声音是否能生成，以制作页面实际显示的可用服务为准，不能因为有按钮就认为已经配置成功。','在「媒体准备」选择需求和生成范围、服务模型，核对调用上限、材料发送与费用条件后「确认并开始制作」。结果返回后查看候选，按“返回后怎么选用”明确由你比较或自动选用。自动写作不会连带调用所有图片、视频和配音服务；未配置能力会明确阻断。']},
  {title:'回到镜头检查，逐部分继续',text:['从「素材」返回原镜头，检查画面和声音是否合用；需要时只重做选中的镜头或素材，不必推倒全部成果。想检查连续播放，按手动版第8步进入现有看片页，明确准备看片计划和素材。','当前没有一句话从创意自动导出整片的功能。Agent 完成写稿、分镜或素材生成后，仍由你检查内容和实际播放效果，再分别决定本次选用、批准与正式采用。']},
 ],
 common:[
  {title:'笔记到底存在哪里？',text:['顶栏「创作笔记」中选择保存位置。选“新建「工作台笔记」子目录作为笔记总目录”时：例如选 /我的笔记，最后总目录是 /我的笔记/工作台笔记。选“使用所选文件夹作为笔记总目录”时：最后总目录就是 /我的笔记，不再加一层。','总目录内仍按作品分类，也可存「随手灵感」。确认前看最终总目录和文件示例；保存后看实际文件路径，同名文件可能另编号。笔记不会自动成为写作材料，需另行明确加入作品资料并选用。']},
  {title:'为什么新稿没有改变旧方案？',text:['制作方案记住你当时选择的保存版本和片段。修改正文、另存新版本或更改文稿所在分集，不会自动改写已经整理的方案。需要按新稿制作时，请回「本地整理」或「生成分镜方案」重新选择；已有方案和原稿保留。']},
  {title:'为什么提示不分集或多集冲突？',text:['检查的是这篇剧本实际放在哪一集、所选原文写了哪些集。作品已有分集，不代表项目级文稿也已放到其中一集。可用「整理」更改所在分集；一篇写了多集时，要分别保存各集稿件，建立一个分集不会自动拆稿。标题写错则修改标题，再保存版本、重选剧本。']},
  {title:'本地整理和生成分镜有什么区别？',text:['「本地整理」按规则把所选原文整理成镜头、声音和素材需求，不调用模型，适合人工起步。「生成分镜方案」让 Agent 按你确认的范围设计分镜，会实际调用模型。两者的结果都需要检查，之后都可以人工修改。']},
  {title:'保存、本次选用、批准、正式采用',text:['保存：留下正文或方案的一个版本。本次选用：这次工作继续使用哪份稿、哪份素材，可以由你明确选择，也可按确认的规则自动选择。批准：你已审阅并认可这一版。正式采用：你明确把这一版定为正式使用的版本。四者不能相互代替；查看和缩略预览不会自动记录人审。']},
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
