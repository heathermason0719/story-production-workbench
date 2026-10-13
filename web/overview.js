import {createNavigation} from './navigation.js';
import {shortId} from './navigation-state.js';
const $=id=>document.getElementById(id),types={story:'故事文稿',av:'镜头与视听方案',image:'图片素材',video:'视频素材',audio:'声音素材',edit:'看片计划',reuse:'复用素材',shot:'来源镜头',reference:'创作参考'};
let data;
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
function renderCards(container,items,kind){
 container.replaceChildren();
 for(const item of items){const card=el('article','');card.className='overview-card';card.dataset.itemKind=kind;card.dataset.objectId=item.objectId??'';card.dataset.revisionId=item.revisionId??'';
  const metadata=data.objects.find(o=>o.objectId===item.objectId),type=types[item.type??metadata?.type]??'作品内容',title=item.name??metadata?.name??item.label??'待核对事项';
  if(metadata?.materialLocation){const review=el('a','比较与审阅此准确素材');review.className='overview-open';review.href=navigation.href('/materials',{objectId:item.objectId,revisionId:item.revisionId??null,...metadata.materialLocation});card.append(review);}
  const label=el('span',type);label.className='overview-type';const heading=el('h3',title),identity=el('p',`对象 ${shortId(item.objectId)}${item.revisionId?' · 版本 '+shortId(item.revisionId):''}`);identity.className='overview-id';
  const episode=data.episodes.find(e=>e.objectId===(item.episodeId??metadata?.episodeId));card.append(label,heading,identity,el('p',episode?`${episode.name} · ${shortId(episode.objectId)}`:'作品级内容 · 无分集归属'));
  if(kind==='pending')card.append(el('p',item.runId?'执行产物已保存 · 等待准确人审':'候选已保存 · 无关联后台执行记录'));
  if(kind==='saved'){const roles=item.roles??[];card.append(el('p',roles.includes('selection')?'正式采用版本'+(roles.includes('head')?' · 同时为当前保存头':''):'已保存版本 · 不等于正式采用'));}
  if(kind==='attention'){card.append(el('p',item.message??item.label??item.status??'待核对'));if(item.status)card.append(el('p',`记录状态：${item.status}`));if(item.diagnostic)card.append(el('p',typeof item.diagnostic==='string'?item.diagnostic:JSON.stringify(item.diagnostic)));}
  if(item.objectId){const a=el('a',kind==='pending'?'打开准确候选':kind==='saved'?'从此版本继续':'打开对象核对');a.href=navigation.href(item.path??metadata?.path??'/',{objectId:item.objectId,revisionId:item.revisionId??null,directionId:null});a.className='overview-open';card.append(a);}else card.append(el('p','此记录暂无可定位对象，请由受信宿主核对。'));
  container.append(card);
 }
 if(!items.length)container.append(el('p',kind==='pending'?'当前范围没有尚待人审的已登记候选。':kind==='attention'?'当前范围没有查询到需要核对的执行事项。':'当前范围尚无已保存版本。可通过故事或镜头入口查看已有空对象，或在 Codex 中继续创作。'));
}
function render(result){data=result;$('pending-count').textContent=String(data.pending.length);$('saved-count').textContent=String(data.saved.length);$('attention-count').textContent=String(data.attention.length);renderCards($('overview-pending'),data.pending,'pending');renderSaved();renderCards($('overview-attention'),data.attention,'attention');$('overview-status').textContent='已从作品后台读取；当前所看版本不会因后台更新自动更换。';$('overview-measure').textContent=`本次范围含 ${data.objects.length} 个对象、${data.runs.length} 条实际执行记录。无后台执行记录不等于没有 Codex 创作活动。`;if(!data.objects.length)navigation.showEmpty('这个范围还没有创作内容。可先在 Codex 中明确作品与创作要求，由受信作品入口保存；已有其他分集时也可以明确切换范围。', [['/','进入故事'],['/av','进入镜头与方案']]);else navigation.showEmpty('');}
function renderSaved(){const q=$('overview-search').value.trim().toLowerCase();renderCards($('overview-saved'),data.saved.filter(i=>{const o=data.objects.find(o=>o.objectId===i.objectId);return `${o?.name??''} ${types[o?.type]??''} ${i.objectId} ${i.revisionId}`.toLowerCase().includes(q);}),'saved');}
const navigation=createNavigation({onEnter:()=>render(navigation.data),onOverview:result=>{if(data)render(result);}});
$('overview-refresh').onclick=async()=>{try{await navigation.refreshSummary();}catch(e){$('overview-status').textContent='本次未能读取最新状态；下面保留上次读取的内容，请勿将其视为当前事实。';navigation.reportError(e);}};
$('overview-search').oninput=()=>{if(data)renderSaved();};
await navigation.start();
