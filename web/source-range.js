export function sourceSegments(text,start,end){
  const chars=Array.from(text);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>chars.length)throw Object.assign(Error('原文范围无法核对，请保留准确版本并检查来源。'),{code:'NAV_SOURCE_RANGE'});
  return [chars.slice(0,start).join(''),chars.slice(start,end).join(''),chars.slice(end).join('')];
}
export function markSource(container,text,start,end){
  const [before,selected,after]=sourceSegments(text,start,end),mark=document.createElement('mark');
  mark.textContent=selected;mark.dataset.sourceStart=start;mark.dataset.sourceEnd=end;
  container.replaceChildren(document.createTextNode(before),mark,document.createTextNode(after));return mark;
}
export function selectedSource(element){
  const selection=getSelection();if(selection.rangeCount!==1||selection.isCollapsed)throw Error('请在所选剧本正文中划选一段文字。');
  const range=selection.getRangeAt(0);if(!element.contains(range.startContainer)||!element.contains(range.endContainer))throw Error('请只划选剧本正文。');
  const prefix=range.cloneRange();prefix.selectNodeContents(element);prefix.setEnd(range.startContainer,range.startOffset);
  const start=Array.from(prefix.toString()).length,end=start+Array.from(range.toString()).length;
  const text=sourceSegments(element.textContent,start,end)[1];if(text!==range.toString())throw Error('所选范围无法核对，请重新划选。');return {start,end,text};
}
