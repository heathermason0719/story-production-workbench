// URL and preference values identify a location; they never authorize access.
export const workspacePages = [
  ['/overview', '作品总览'], ['/', '故事'], ['/av', '镜头与声音'],
  ['/materials', '素材审阅'], ['/images', '图片'], ['/videos', '视频'], ['/audio', '声音'],
  ['/edit', '看片'], ['/reuse', '素材复用']
];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const error = code => { throw Object.assign(new Error(code), {code}); };
export function readLocation(search, path = '/') {
  if (!workspacePages.some(([p]) => p === path)) error('NAV_ROUTE_MISMATCH');
  const params = new URLSearchParams(search);
  for (const key of ['project','episode','object','document','revision','direction','shot','cue','start','end','from','plan','planRevision','requirement','compareObject','compareRevision','avShot','avCue','mode']) {
    if (params.getAll(key).length > 1) error('NAV_INVALID_LOCATION');
  }
  if (params.has('object') && params.has('document') && params.get('object') !== params.get('document')) error('NAV_INVALID_LOCATION');
  const value = {path, projectId: params.get('project') || null,
    episode: params.get('episode') ?? null, objectId: params.get('object') ?? params.get('document') ?? null,
    revisionId: params.get('revision') ?? null, directionId: params.get('direction') ?? null};
  for (const key of ['projectId','objectId','revisionId','directionId']) if (value[key] !== null && !uuid.test(value[key])) error('NAV_INVALID_LOCATION');
  if (value.episode !== null && !['all','project'].includes(value.episode) && !uuid.test(value.episode)) error('NAV_INVALID_LOCATION');
  if ((value.objectId || value.episode || value.revisionId || value.directionId) && !value.projectId) error('NAV_CONTEXT_REQUIRED');
  if ((value.revisionId || value.directionId) && !value.objectId) error('NAV_TARGET_REQUIRED');
  for(const [key,field] of [['shot','shotId'],['cue','cueId'],['plan','planId'],['planRevision','planRevisionId'],['requirement','requirementId'],['compareObject','compareObjectId'],['compareRevision','compareRevisionId'],['avShot','avShotId'],['avCue','avCueId']])if(params.has(key)){
    if(!uuid.test(params.get(key)))error('NAV_INVALID_LOCATION');value[field]=params.get(key);
  }
  if((value.shotId||value.cueId)&&(path!=='/av'||!value.objectId||!value.revisionId))error('NAV_INVALID_LOCATION');
  if(value.planId||value.planRevisionId||value.requirementId)if(!value.projectId||!value.planId||!value.planRevisionId||!['/materials','/images','/videos','/audio','/edit'].includes(path)||(path==='/edit'?!!value.requirementId:!value.requirementId))error('NAV_INVALID_LOCATION');
  if(value.compareObjectId||value.compareRevisionId)if(path!=='/materials'||!value.compareObjectId||!value.compareRevisionId||!value.objectId||!value.revisionId)error('NAV_INVALID_LOCATION');
  if(value.avShotId||value.avCueId)if(path!=='/materials'||!value.planId||!value.planRevisionId||!value.requirementId)error('NAV_INVALID_LOCATION');
  if(params.has('start')||params.has('end')){
    for(const [key,field] of [['start','sourceStart'],['end','sourceEnd']]){if(!/^\d+$/.test(params.get(key)??''))error('NAV_INVALID_LOCATION');value[field]=Number(params.get(key));if(!Number.isSafeInteger(value[field]))error('NAV_INVALID_LOCATION');}
    if(path!=='/'||!value.revisionId||value.sourceEnd<=value.sourceStart)error('NAV_INVALID_LOCATION');
  }
  if(params.has('mode')){
    if(path!=='/edit'||params.get('mode')!=='preview'||!value.objectId||!value.revisionId)error('NAV_INVALID_LOCATION');
    value.playbackMode='preview';
  }
  if(params.has('from')){
    const from=params.get('from'),originPath=from.startsWith('/av?')?'/av':from.startsWith('/materials?')?'/materials':null;
    if(!originPath||from.includes('#')||from.includes('://'))error('NAV_INVALID_LOCATION');
    const search=from.slice(originPath.length+1),originParams=new URLSearchParams(search);if(originParams.has('from'))error('NAV_INVALID_LOCATION');
    const origin=readLocation(search,originPath);if(origin.projectId!==value.projectId||!(originPath==='/av'?origin.objectId&&origin.revisionId:origin.planId&&origin.planRevisionId&&origin.requirementId))error('NAV_INVALID_LOCATION');value.returnTo=from;
  }
  return value;
}
export function locationURL(value) {
  const p = new URLSearchParams();
  for (const [key, field] of [['project','projectId'],['episode','episode'],['object','objectId'],['revision','revisionId'],['direction','directionId'],['shot','shotId'],['cue','cueId'],['start','sourceStart'],['end','sourceEnd'],['from','returnTo'],['plan','planId'],['planRevision','planRevisionId'],['requirement','requirementId'],['compareObject','compareObjectId'],['compareRevision','compareRevisionId'],['avShot','avShotId'],['avCue','avCueId'],['mode','playbackMode']]) {
    if (value[field] !== null && value[field] !== undefined && value[field] !== '') p.set(key, value[field]);
  }
  const path = value.path ?? '/overview';
  readLocation(p.toString(), path);
  return path + (p.size ? '?' + p : '');
}
export function routePreferenceKey(value) { return `${value.projectId}|${value.episode}|${value.path}`; }
export function rememberedLocation(preferences, actorId, path, explicit) {
  if (explicit.projectId) return explicit; // Even an invalid or revoked explicit project must not fall back.
  const last = preferences?.actorId === actorId ? preferences.last : null;
  if (!last?.projectId) return explicit;
  const scope = {path, projectId:last.projectId, episode:last.episode ?? null};
  const stored = preferences.routes?.[routePreferenceKey(scope)];
  return readLocation(locationURL({...scope,...stored,path}).split('?')[1] ?? '',path);
}
export function inEpisode(episode, episodeId) {
  return episode === 'all' || (episode === 'project' ? episodeId == null : episodeId === episode);
}
export function shortId(id) { return id ? id.slice(0,8) : '未指定'; }
