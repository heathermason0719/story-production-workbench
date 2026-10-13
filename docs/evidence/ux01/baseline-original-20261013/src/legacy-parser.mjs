import { canonical, hash, DomainError, plain } from './contracts.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_BYTES = 512 * 1024, MAX_ENTITIES = 5000;

function sourceError() { throw new DomainError('INVALID_IMPORT_SOURCE'); }
function safeString(value, max = 500) { return typeof value === 'string' && value.length <= max && value.trim() && !/\p{Cc}/u.test(value) && !/(?:[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF])/u.test(value); }
function validContent(value) { return typeof value === 'string' && !/(?:[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF])/u.test(value); }
function bodyText(value) { return validContent(value) && value.trim(); }
function text(value) { return safeString(value) ? value : null; }
function pathPointer(path, ...parts) { return `${path}/${parts.map(x => String(x).replaceAll('~', '~0').replaceAll('/', '~1')).join('/')}`; }

// JSON.parse intentionally cannot observe duplicate object keys; this tiny parser can.
function strictJson(input) {
  let i = 0;
  const ws = () => { while (/\s/.test(input[i])) i++; };
  const atom = () => {
    ws(); const start = i;
    if (input[i] === '"') { i++; while (i < input.length) { if (input[i] === '\\') { i += 2; continue; } if (input[i++] === '"') break; } const raw = input.slice(start, i); try { return JSON.parse(raw); } catch { throw Error('json'); } }
    while (i < input.length && !/[\s,}\]]/.test(input[i])) i++;
    try { return JSON.parse(input.slice(start, i)); } catch { throw Error('json'); }
  };
  const value = () => {
    ws();
    if (input[i] === '{') { i++; const out = {}; const seen = new Set(); ws(); if (input[i] === '}') { i++; return out; }
      while (true) { ws(); if (input[i] !== '"') throw Error('json'); const key = atom(); if (seen.has(key)) throw Error('duplicate key'); seen.add(key); ws(); if (input[i++] !== ':') throw Error('json'); Object.defineProperty(out, key, { value: value(), enumerable: true, configurable: true, writable: true }); ws(); if (input[i] === '}') { i++; return out; } if (input[i++] !== ',') throw Error('json'); }
    }
    if (input[i] === '[') { i++; const out = []; ws(); if (input[i] === ']') { i++; return out; } while (true) { out.push(value()); ws(); if (input[i] === ']') { i++; return out; } if (input[i++] !== ',') throw Error('json'); } }
    return atom();
  };
  const result = value(); ws(); if (i !== input.length) throw Error('json'); return result;
}

function jsonFrom(content) {
  const fences = [...content.matchAll(/```([\w-]*)[^\n]*\n[\s\S]*?\n```/g)];
  const jsonFences = [...content.matchAll(/```json[ \t]*\r?\n([\s\S]*?)\r?\n```/gi)];
  if (fences.length !== 0 && (fences.length !== 1 || jsonFences.length !== 1)) throw Error('json');
  return strictJson(jsonFences.length ? jsonFences[0][1] : content);
}

function makeResult(source) {
  const diagnostics = [], entities = [], seen = new Set();
  const diag = (severity, code, file, message, pointer, line) => diagnostics.push({ severity, code, sourceKey: file.sourceKey, path: file.path, ...(pointer ? { pointer } : {}), ...(line ? { line } : {}), message });
  const entity = (data, file) => {
    if (!safeString(data.name)) diag('error', 'INVALID_ENTITY_NAME', file, 'Entity name must be a safe non-empty label up to 500 characters', data.locator?.pointer, data.locator?.line);
    if (seen.has(data.key)) { diag('error', 'DUPLICATE_ENTITY_KEY', file, `Duplicate source identity ${data.key}`); return null; }
    if (entities.length >= MAX_ENTITIES) { diag('error', 'ENTITY_LIMIT', file, 'Import has too many entities'); return null; }
    seen.add(data.key); entities.push({ parentKey: null, displayNumber: null, refs: [], ...data, content: { schema: 'text/v1', text: data.content?.text ?? '' } }); return entities.at(-1);
  };
  return { diagnostics, entities, diag, entity };
}

function warnUnknown(obj, allowed, file, pointer, diag) {
  if (!plain(obj)) return;
  for (const key of Object.keys(obj)) if (!allowed.includes(key)) diag('warning', 'UNKNOWN_FIELD', file, `Unknown field ${key} is preserved in source text`, pathPointer(pointer, key));
}
function validateOptionalIds(root, file, diag) {
  const ids = new Set();
  const walk = (value, pointer = '') => {
    if (Array.isArray(value)) return value.forEach((item, index) => walk(item, pathPointer(pointer, index)));
    if (!plain(value)) return;
    if (Object.hasOwn(value, 'id')) {
      const id = value.id, valid = (Number.isSafeInteger(id) && id > 0) || (typeof id === 'string' && id.trim() && id.length <= 500 && !/\p{Cc}/u.test(id));
      if (!valid) diag('error', 'INVALID_LEGACY_ID', file, 'Optional source id must be a positive integer or non-empty safe string', pathPointer(pointer, 'id'));
      else { const fingerprint = `${typeof id}:${id}`; if (ids.has(fingerprint)) diag('error', 'DUPLICATE_LEGACY_ID', file, 'Optional source id is duplicated', pathPointer(pointer, 'id')); ids.add(fingerprint); }
    }
    for (const [name, child] of Object.entries(value)) if (name !== 'id') walk(child, pathPointer(pointer, name));
  };
  walk(root);
}
function key(ns, type, value) { return `${ns}:${type}:${String(value)}`; }

function parseJson(source, result) {
  for (const file of source.files) {
    let root;
    try { root = jsonFrom(file.content); } catch { result.diag('error', 'INVALID_JSON', file, 'Expected exactly one valid JSON document with no duplicate keys'); continue; }
    if (!plain(root) || root.format_version !== 1) { result.diag('error', 'UNSUPPORTED_FORMAT_VERSION', file, 'legacy-json-v1 requires format_version 1', '/format_version'); continue; }
    validateOptionalIds(root, file, result.diag);
    warnUnknown(root, ['format_version', 'title', 'characters', 'scenes', 'episodes'], file, '', result.diag);
    const characters = Array.isArray(root.characters) ? root.characters : [];
    const locations = Array.isArray(root.scenes) ? root.scenes : [];
    const episodes = Array.isArray(root.episodes) ? root.episodes : [];
    if (!episodes.length) result.diag('error', 'EMPTY_IMPORT', file, 'Script must contain at least one episode', '/episodes');
    if (!Array.isArray(root.characters) || !Array.isArray(root.scenes) || !Array.isArray(root.episodes)) result.diag('error', 'INVALID_JSON_SHAPE', file, 'characters, scenes, and episodes must be arrays');
    const chars = new Map(), locs = new Map(), episodeNumbers = new Set(), sceneNumbers = new Set(), registryTerms = new Map();
    const registerTerms = (owner, aliases, pointer) => {
      const terms = [owner, ...(Array.isArray(aliases) ? aliases : [])];
      if (Object.hasOwn({ aliases }, 'aliases') && aliases !== undefined && !Array.isArray(aliases)) result.diag('error', 'INVALID_ALIASES', file, 'Aliases must be an array', pathPointer(pointer, 'aliases'));
      const local = new Set(); for (let ai = 0; ai < terms.length; ai++) { const term = text(terms[ai]), tp = ai ? pathPointer(pointer, 'aliases', ai - 1) : pathPointer(pointer, 'name'); if (!term || local.has(term)) { result.diag('error', 'DUPLICATE_ALIAS', file, 'Name or alias must be non-empty and unique for this entity', tp); continue; } local.add(term); if (registryTerms.has(term)) result.diag('error', 'ALIAS_CONFLICT', file, 'Name or alias conflicts with another registry entity', tp); else registryTerms.set(term, owner); }
    };
    for (let ci = 0; ci < characters.length; ci++) {
      const character = characters[ci], p = pathPointer('', 'characters', ci); warnUnknown(character, ['id', 'name', 'aliases', 'variants'], file, p, result.diag);
      const name = text(character?.name); if (!name || chars.has(name)) { result.diag('error', 'DUPLICATE_CHARACTER', file, 'Character name must be non-empty and unique', p); continue; }
      registerTerms(name, character.aliases, p);
      const ck = key(source.namespace, 'character', name); chars.set(name, ck); result.entity({ key: ck, kind: 'Character', name, semanticType: 'Character', locator: { sourceKey: file.sourceKey, path: file.path, pointer: p }, content: { text: canonical(character) } }, file);
      if (Object.hasOwn(character, 'variants') && !Array.isArray(character.variants)) result.diag('error', 'INVALID_VARIANTS', file, 'Variants must be an array', pathPointer(p, 'variants'));
      const variants = Array.isArray(character.variants) ? character.variants : [];
      const variantNames = new Set(); for (let vi = 0; vi < variants.length; vi++) { const variant = text(variants[vi]); if (!variant || variantNames.has(variant)) { result.diag('error', 'DUPLICATE_VARIANT', file, 'Character variant must be non-empty and unique', pathPointer(p, 'variants', vi)); continue; } variantNames.add(variant); result.entity({ key: key(source.namespace, 'character-variant', `${name}:${variant}`), kind: 'Variant', name: variant, parentKey: ck, semanticType: 'CharacterVariant', locator: { sourceKey: file.sourceKey, path: file.path, pointer: pathPointer(p, 'variants', vi) }, refs: [{ key: ck, role: 'parent' }], content: { text: canonical({ name: variant }) } }, file); }
    }
    for (let li = 0; li < locations.length; li++) {
      const location = locations[li], p = pathPointer('', 'scenes', li); warnUnknown(location, ['id', 'name', 'aliases', 'variants'], file, p, result.diag);
      const name = text(location?.name); if (!name || locs.has(name)) { result.diag('error', 'DUPLICATE_LOCATION', file, 'Location name must be non-empty and unique', p); continue; }
      registerTerms(name, location.aliases, p);
      const lk = key(source.namespace, 'location', name); locs.set(name, lk); result.entity({ key: lk, kind: 'Location', name, semanticType: 'Location', locator: { sourceKey: file.sourceKey, path: file.path, pointer: p }, content: { text: canonical(location) } }, file);
      if (Object.hasOwn(location, 'variants') && !Array.isArray(location.variants)) result.diag('error', 'INVALID_VARIANTS', file, 'Variants must be an array', pathPointer(p, 'variants'));
      const variants = Array.isArray(location.variants) ? location.variants : []; const names = new Set(); for (let vi = 0; vi < variants.length; vi++) { const variant = text(variants[vi]); if (!variant || names.has(variant)) { result.diag('error', 'DUPLICATE_VARIANT', file, 'Location variant must be non-empty and unique', pathPointer(p, 'variants', vi)); continue; } names.add(variant); result.entity({ key: key(source.namespace, 'location-variant', `${name}:${variant}`), kind: 'Variant', name: variant, parentKey: lk, semanticType: 'LocationVariant', locator: { sourceKey: file.sourceKey, path: file.path, pointer: pathPointer(p, 'variants', vi) }, refs: [{ key: lk, role: 'parent' }], content: { text: canonical({ name: variant }) } }, file); }
    }
    for (let ei = 0; ei < episodes.length; ei++) {
      const episode = episodes[ei], ep = episode?.ep_num, p = pathPointer('', 'episodes', ei); warnUnknown(episode, ['id', 'ep_num', 'title', 'scenes'], file, p, result.diag);
      if (!Number.isSafeInteger(ep) || ep < 1 || episodeNumbers.has(ep)) { result.diag('error', 'DUPLICATE_EPISODE', file, 'Episode number must be a unique positive integer', pathPointer(p, 'ep_num')); continue; } episodeNumbers.add(ep);
      const ek = key(source.namespace, 'episode', ep); result.entity({ key: ek, kind: 'Episode', name: text(episode.title) ?? `Episode ${ep}`, displayNumber: ep, semanticType: 'Episode', locator: { sourceKey: file.sourceKey, path: file.path, pointer: p }, content: { text: canonical(episode) } }, file);
      const scenes = Array.isArray(episode.scenes) ? episode.scenes : []; if (!Array.isArray(episode.scenes)) result.diag('error', 'INVALID_SCENES', file, 'Episode scenes must be an array', pathPointer(p, 'scenes')); else if (!scenes.length) result.diag('error', 'EMPTY_EPISODE', file, 'Episode must contain scenes', pathPointer(p, 'scenes'));
      for (let si = 0; si < scenes.length; si++) {
        const scene = scenes[si], sp = pathPointer(p, 'scenes', si); if (!plain(scene)) { result.diag('error', 'INVALID_SCENE', file, 'Scene must be an object', sp); continue; } const sn = text(scene.scene_num); warnUnknown(scene, ['id', 'scene_num', 'location', 'time_of_day', 'interior', 'scene_variant', 'shots'], file, sp, result.diag);
        if (!sn || sceneNumbers.has(sn)) result.diag('error', 'DUPLICATE_SCENE', file, 'Scene number must be unique', pathPointer(sp, 'scene_num')); else sceneNumbers.add(sn);
        if (sn && !/^[1-9][0-9]*-[1-9][0-9]*$/.test(sn)) result.diag('error','INVALID_SCENE_NUMBER',file,'Scene number must be episode-scene positive integers',pathPointer(sp,'scene_num'));
        if (sn && !sn.startsWith(`${ep}-`)) result.diag('error', 'SCENE_EPISODE_MISMATCH', file, 'Scene number does not belong to its episode', pathPointer(sp, 'scene_num'));
        const location = text(scene?.location), lk = locs.get(location); if (!lk) result.diag('error', 'UNKNOWN_LOCATION', file, 'Scene location is not registered', pathPointer(sp, 'location'));
        const sk = key(source.namespace, 'scene', `${ep}:${sn ?? si}`); result.entity({ key: sk, kind: 'Document', name: sn ?? `Scene ${si + 1}`, parentKey: ek, semanticType: 'StoryScene', locator: { sourceKey: file.sourceKey, path: file.path, pointer: sp }, refs: lk ? [{ key: lk, role: 'location' }] : [], content: { text: canonical(scene) } }, file);
        const shots = Array.isArray(scene.shots) ? scene.shots : []; if (!Array.isArray(scene.shots)) result.diag('error', 'INVALID_SHOTS', file, 'Scene shots must be an array', pathPointer(sp, 'shots')); else if (!shots.length) result.diag('error', 'EMPTY_SCENE', file, 'Scene must contain shots', pathPointer(sp, 'shots')); for (let shi = 0; shi < shots.length; shi++) {
          const shot = shots[shi], hp = pathPointer(sp, 'shots', shi), refs = [{ key: sk, role: 'scene' }]; warnUnknown(shot, ['id', 'duration', 'characters', 'scene_variant', 'lines'], file, hp, result.diag);
          if (!plain(shot)) { result.diag('error', 'INVALID_SHOT', file, 'Shot must be an object', hp); continue; }
          if (!Array.isArray(shot.lines) || shot.lines.length === 0) result.diag('error', 'EMPTY_SHOT', file, 'Shot must contain at least one source line', hp);
          if (!Object.hasOwn(shot, 'duration')) result.diag('warning', 'DURATION_NOT_PROVIDED', file, 'Shot duration was not provided and no estimate was invented', pathPointer(hp, 'duration'));
          else if (!Number.isFinite(shot.duration) || shot.duration <= 0) result.diag('error', 'INVALID_DURATION', file, 'Duration must be finite and positive', pathPointer(hp, 'duration'));
          else if (shot.duration > 15) result.diag('warning', 'DURATION_REVIEW_REQUIRED', file, 'Duration above the legacy 15-second heuristic was preserved for review', pathPointer(hp, 'duration'));
          if (Object.hasOwn(shot,'characters') && !Array.isArray(shot.characters)) result.diag('error','INVALID_CHARACTERS',file,'Shot characters must be an array',pathPointer(hp,'characters'));
          const appearances = Array.isArray(shot.characters) ? shot.characters : []; const present = new Set(), appearanceKeys = new Set(), refKeys = new Set(['scene:' + sk]);
          for (let ai = 0; ai < appearances.length; ai++) { const appearance = appearances[ai], ap = pathPointer(hp, 'characters', ai); warnUnknown(appearance, ['name', 'variant'], file, ap, result.diag); const characterKey = chars.get(text(appearance?.name)); if (!characterKey) { result.diag('error', 'UNKNOWN_CHARACTER', file, 'Shot character is not registered', ap); continue; } const appearanceKey = `${appearance.name}:${appearance.variant ?? ''}`; if (appearanceKeys.has(appearanceKey)) { result.diag('error', 'DUPLICATE_APPEARANCE', file, 'Shot character appearance is duplicated', ap); continue; } appearanceKeys.add(appearanceKey); present.add(text(appearance.name)); if (!refKeys.has('character:' + characterKey)) { refs.push({ key: characterKey, role: 'character' }); refKeys.add('character:' + characterKey); } const vk = key(source.namespace, 'character-variant', `${appearance.name}:${appearance.variant}`); if (!Object.hasOwn(appearance, 'variant')) result.diag('warning', 'VARIANT_NOT_PROVIDED', file, 'Character variant was not provided', ap); else if (!text(appearance.variant) || !result.entities.some(e => e.key === vk)) result.diag('error', 'UNKNOWN_CHARACTER_VARIANT', file, 'Shot character variant is not registered', ap); else if (!refKeys.has('variant:' + vk)) { refs.push({ key: vk, role: 'variant' }); refKeys.add('variant:' + vk); } }
          for (let line = 0; line < (Array.isArray(shot.lines) ? shot.lines.length : 0); line++) { const item = shot.lines[line], lp = pathPointer(hp, 'lines', line); warnUnknown(item, ['type', 'content', 'speaker', 'state'], file, lp, result.diag); if (!plain(item) || !['action', 'dialogue'].includes(item.type) || !bodyText(item.content)) { result.diag('error', 'INVALID_LINE', file, 'Line requires type action/dialogue and non-empty content', lp); continue; } if (item.type === 'dialogue' && !text(item.speaker)) result.diag('error', 'INVALID_SPEAKER', file, 'Dialogue requires a non-empty speaker', pathPointer(lp, 'speaker')); else if (text(item.speaker) && (!chars.has(item.speaker) || !present.has(item.speaker))) result.diag('error', 'INVALID_SPEAKER', file, 'Dialogue speaker must be registered and present in this shot', pathPointer(lp, 'speaker')); if (item.type === 'dialogue' && Number.isFinite(shot.duration) && item.content.length / 4 > shot.duration) result.diag('warning', 'LONG_DIALOGUE', file, 'Character-count duration heuristic requires review; original text was preserved', pathPointer(lp, 'content')); }
          const locationVariant = text(shot?.scene_variant); if(Object.hasOwn(shot,'scene_variant')&&!locationVariant) result.diag('error','UNKNOWN_LOCATION_VARIANT',file,'Scene variant must be a registered name',pathPointer(hp,'scene_variant')); if (locationVariant && !result.entities.some(e => e.key === key(source.namespace, 'location-variant', `${location}:${locationVariant}`))) result.diag('error', 'UNKNOWN_LOCATION_VARIANT', file, 'Shot location variant is not registered', pathPointer(hp, 'scene_variant'));
          if (locationVariant && result.entities.some(e=>e.key===key(source.namespace,'location-variant',`${location}:${locationVariant}`))) refs.push({key:key(source.namespace,'location-variant',`${location}:${locationVariant}`),role:'location-variant'});
          result.diag('warning', 'POSITIONAL_SHOT_KEY', file, 'Shot identity is positional because this format has no stable shot ID', hp);
          result.entity({ key: key(source.namespace, 'shot', `${ep}:${sn ?? si}:${shi + 1}`), kind: 'Shot', name: `Shot ${shi + 1}`, parentKey: ek, semanticType: 'Shot', locator: { sourceKey: file.sourceKey, path: file.path, pointer: hp }, refs, content: { text: canonical({ ...shot, sourceLineOrder: (Array.isArray(shot.lines) ? shot.lines : []).map((line, index) => ({ ...line, index })) }) } }, file);
        }
      }
    }
  }
}

function parseWriter(source, result) {
  const docs = new Set();
  for (const file of source.files) {
    if (!text(file.documentKey) || !Number.isSafeInteger(file.version) || file.version < 1 || !(Number.isSafeInteger(file.episodeNumber) || file.episodeNumber === null) || !bodyText(file.content)) { result.diag('error', 'INVALID_WRITER_FILE', file, 'writer-text requires non-empty content, documentKey, positive version, and episodeNumber'); continue; }
    const identity = `${file.documentKey}:${file.version}`;
    if (docs.has(identity)) { result.diag('error', 'DUPLICATE_DOCUMENT_VERSION', file, 'A document version may occur only once per import'); continue; } docs.add(identity);
    const documentKey = key(source.namespace, 'document', file.documentKey), episodeKey = file.episodeNumber === null ? null : key(source.namespace, 'episode', file.episodeNumber);
    if (file.episodeNumber !== null && !result.entities.some(e => e.key === episodeKey)) result.entity({ key: episodeKey, kind: 'Episode', name: `Episode ${file.episodeNumber}`, displayNumber: file.episodeNumber, semanticType: 'Episode', locator: { sourceKey: file.sourceKey, path: file.path }, content: { text: canonical({ episodeNumber: file.episodeNumber }) } }, file);
    result.entity({ key: documentKey, kind: 'Document', name: file.documentKey, parentKey: episodeKey, sourceVersion: file.version, semanticType: 'WriterText', locator: { sourceKey: file.sourceKey, path: file.path }, content: { text: file.content } }, file);
  }
}

function parseText(source, result, variant) {
  for (const file of source.files) {
    const lines = file.content.split(/\r?\n/); let episode = null, scene = null, shot = null, sceneLines = [], shotLines = []; const seenEpisodes = new Set(), seenScenes = new Set();
    const closeShot = () => { if (!shot) return; shot.content.text = canonical({ duration:shot.duration, sourceLineOrder: shotLines }); if (shotLines.length <= 1) result.diag('error', 'EMPTY_SHOT', file, 'Shot heading has no source content', undefined, shot.locator.line); if (!shot.duration) result.diag('warning', 'DURATION_NOT_PROVIDED', file, 'Shot has no source duration and no estimate was invented', undefined, shot.locator.line); shot = null; shotLines = []; };
    const closeScene = () => { closeShot(); if (scene) scene.content.text = canonical({ sourceLineOrder: sceneLines }); scene = null; sceneLines = []; };
    const episodeRe = variant === 'a' ? /^#\s*第\s*(\d+)\s*集\s*·\s*《(.+)》\s*$/ : /^【第\s*(\d+)\s*集[：:]\s*(.+)】\s*$/;
    const sceneRe = variant === 'a' ? /^###\s*场景\s+([^·\s]+)\s*·\s*(.+?)\s*\(([^/()]+)\s*\/\s*([^()]+)\)\s*$/ : /^场景\s+([^\s]+)\s+(.+?)\s+([^\s]+)\s+([^\s]+)\s*$/;
    const shotRe = variant === 'a' ? /^\*\*镜\s*(\d+)【(.+?)\s*·\s*([\d.]+)s】\*\*\s*$/ : /^beat_(\d+)\s*\|\s*([\d.]+)s\s*$/;
    for (let index = 0; index < lines.length; index++) {
      const raw = lines[index], line = index + 1, value = raw.trim(); if (!value) continue;
      let m;
      if ((m = value.match(episodeRe))) { closeScene(); const number = Number(m[1]), ek = key(source.namespace, 'episode', number); if (!Number.isSafeInteger(number) || number < 1) result.diag('error', 'INVALID_EPISODE', file, 'Episode number must be a positive safe integer', undefined, line); if (seenEpisodes.has(number) || result.entities.some(e=>e.key===ek)) result.diag('error', 'DUPLICATE_EPISODE', file, 'Episode number is duplicated', undefined, line); seenEpisodes.add(number); episode = { key: ek, number }; if (!result.entities.some(e => e.key === ek)) result.entity({ key: ek, kind: 'Episode', name: m[2].trim(), displayNumber: number, semanticType: 'Episode', locator: { sourceKey: file.sourceKey, path: file.path, line }, content: { text: canonical({ sourceLine: line, title: m[2].trim() }) } }, file); continue; }
      if ((m = value.match(sceneRe))) { closeScene(); if (!episode) { result.diag('error', 'TEXT_SCENE_WITHOUT_EPISODE', file, 'Scene must follow an episode heading', undefined, line); continue; } const sn = m[1], sk = key(source.namespace, 'scene', `${episode.number}:${sn}`); if (!/^[1-9][0-9]*-[1-9][0-9]*$/.test(sn)) result.diag('error','INVALID_SCENE_NUMBER',file,'Scene number must be episode-scene positive integers',undefined,line); if (!sn.startsWith(`${episode.number}-`)) result.diag('error', 'SCENE_EPISODE_MISMATCH', file, 'Scene number does not belong to its episode', undefined, line); if (seenScenes.has(sn)) result.diag('error', 'DUPLICATE_SCENE', file, 'Scene number is duplicated', undefined, line); seenScenes.add(sn); scene = result.entity({ key: sk, kind: 'Document', name: sn, parentKey: episode.key, semanticType: 'StoryScene', locator: { sourceKey: file.sourceKey, path: file.path, line }, content: { text: '' } }, file); sceneLines = [{ index, raw, type: 'heading', sceneNumber: sn, location: m[2].trim(), timeOfDay: m[3].trim(), interior: m[4].trim() }]; continue; }
      if ((m = value.match(shotRe))) { closeShot(); if (!scene || !episode) { result.diag('error', 'TEXT_SHOT_WITHOUT_SCENE', file, 'Shot must follow a scene heading', undefined, line); continue; } const duration = Number(m[variant === 'a' ? 3 : 2]); if (!Number.isFinite(duration) || duration <= 0) result.diag('error', 'INVALID_DURATION', file, 'Duration must be finite and positive', undefined, line); else if (duration > 15) result.diag('warning', 'DURATION_REVIEW_REQUIRED', file, 'Duration above the legacy 15-second heuristic was preserved for review', undefined, line); const number = m[1]; if(!Number.isSafeInteger(Number(number))||Number(number)<1) result.diag('error','INVALID_SHOT_NUMBER',file,'Shot number must be a positive safe integer',undefined,line); const sk = key(source.namespace, 'shot', `${episode.number}:${scene.name}:${number}`); shot = result.entity({ key: sk, kind: 'Shot', name: `Shot ${number}`, parentKey: episode.key, semanticType: 'Shot', locator: { sourceKey: file.sourceKey, path: file.path, line }, refs: [{ key: scene.key, role: 'scene' }], duration, content: { text: '' } }, file); shotLines = [{ index, raw, type: 'heading' }]; continue; }
      if (variant === 'a' && /^\*\*镜\s*\d+【/.test(value)) { result.diag('error', 'INVALID_DURATION', file, 'Shot heading has an invalid duration', undefined, line); continue; }
      if (!scene) { result.diag('error', 'UNRECOGNIZED_LEGACY_LINE', file, 'Line is outside a recognized legacy structure', undefined, line); continue; }
      let parsed;
      if (variant === 'a' && /^\[(旁白|音效)\]/.test(value)) parsed = { type: RegExp.$1 === '旁白' ? 'narration' : 'sound', content: value.slice(4).trim() };
      else if (variant === 'b' && /^【本集结尾钩子：.+】$/.test(value)) parsed = { type: 'hook', content: value.slice(1, -1) };
      else if (variant === 'a' && (m = value.match(/^\[对白\]([^(:：]+)[(（]([^）)]+)[)）][：:]\s*(.+)$/))) parsed = { type: 'dialogue', speaker: m[1].trim(), state: m[2].trim(), content: m[3] };
      else if (variant === 'a' && (m = value.match(/^\[对白\]([^(:：]+)[：:]\s*(.+)$/))) parsed = { type: 'dialogue', speaker: m[1].trim(), content: m[2] };
      else if (variant === 'b' && (m = value.match(/^△\s*(.+)$/))) parsed = { type: 'action', content: m[1] };
      else if (variant === 'b' && (m = value.match(/^([^（(：:]+)[（(]([^）)]+)[）)][：:]\s*(.+)$/))) parsed = { type: 'dialogue', speaker: m[1].trim(), state: m[2].trim(), content: m[3] };
      else if (variant === 'b' && (m = value.match(/^([^（(：:]+)[：:]\s*(.+)$/))) parsed = { type: 'dialogue', speaker: m[1].trim(), content: m[2] };
      else if (variant === 'a' && value.startsWith('[对白]')) { result.diag('error', 'INVALID_DIALOGUE', file, 'Dialogue line does not match legacy-text-a syntax', undefined, line); continue; }
      else if (variant === 'a' && /^(?:#{1,6}\s|\*\*镜|\[对白\])/.test(value)) { result.diag('error','UNRECOGNIZED_LEGACY_LINE',file,'Malformed structure cannot become visual prose',undefined,line); continue; }
      else if (variant === 'a') parsed = { type: 'visual', content: value };
      else { result.diag('error', 'UNRECOGNIZED_LEGACY_LINE', file, 'Line does not match legacy-text-b syntax', undefined, line); continue; }
      const item = { index, ...parsed }; if (parsed.speaker) result.diag('warning', 'UNRESOLVED_SPEAKER', file, 'Speaker was preserved as a source claim because this text format has no character registry', undefined, line); sceneLines.push(item); if (shot) shotLines.push(item);
    }
    closeScene();
  }
}

export function parseLegacy(source) {
  if (!plain(source) || !UUID.test(source.namespace) || !['legacy-json-v1', 'legacy-text-a', 'legacy-text-b', 'writer-text'].includes(source.format) || !Array.isArray(source.files) || source.files.length === 0) sourceError();
  if (Object.keys(source).some(key => !['namespace', 'sourceProject', 'sourceSnapshot', 'format', 'files'].includes(key))) sourceError();
  if (!safeString(source.sourceProject) || !safeString(source.sourceSnapshot) || source.files.length > 100) sourceError();
  let size = 0, sourceKeys = new Set(); for (const file of source.files) {
    const allowed = source.format === 'writer-text' ? ['sourceKey', 'path', 'content', 'documentKey', 'version', 'episodeNumber'] : ['sourceKey', 'path', 'content'];
    if (!plain(file) || Object.keys(file).some(key => !allowed.includes(key)) || !text(file.sourceKey) || sourceKeys.has(file.sourceKey) || !safeString(file.path) || /^(?:\/|\\|[a-zA-Z]:)|(?:^|[\\/])\.\.?(?:$|[\\/])/.test(file.path) || !validContent(file.content)) sourceError();
    if (source.format === 'writer-text' && (!text(file.documentKey) || !Number.isSafeInteger(file.version) || file.version < 1 || !(file.episodeNumber === null || (Number.isSafeInteger(file.episodeNumber) && file.episodeNumber > 0)))) sourceError();
    sourceKeys.add(file.sourceKey); size += Buffer.byteLength(file.content);
  } if (size > MAX_BYTES) sourceError();
  const result = makeResult(source);
  if (source.format === 'legacy-json-v1') parseJson(source, result); else if (source.format === 'writer-text') parseWriter(source, result); else parseText(source, result, source.format === 'legacy-text-a' ? 'a' : 'b');
  if (!result.entities.length && !result.diagnostics.some(d => d.severity === 'error')) result.diag('error', 'EMPTY_IMPORT', source.files[0], 'Import contains no parseable entities');
  return { entities: result.entities, diagnostics: result.diagnostics, files: source.files.map(file => ({ sourceKey: file.sourceKey, path: file.path, content: file.content, hash: hash(file.content) })), topology: result.entities.map(entity => entity.key).join('\n') };
}
