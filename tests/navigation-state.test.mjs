import test from 'node:test';
import assert from 'node:assert/strict';
import {readLocation,locationURL,rememberedLocation,routePreferenceKey,inEpisode} from '../web/navigation-state.js';
const projectId='10000000-0000-4000-8000-000000000001', objectId='20000000-0000-4000-8000-000000000002', revisionId='30000000-0000-4000-8000-000000000003';
test('navigation round trips exact project, Episode and historical revision across pages',()=>{
 const c={path:'/images',projectId,episode:'project',objectId,revisionId,directionId:null};
 assert.deepEqual(readLocation(locationURL(c).split('?')[1],'/images'),c);
 assert.equal(inEpisode('project',null),true);assert.equal(inEpisode('project',objectId),false);
 assert.equal(inEpisode('all',objectId),true);
});
test('explicit locations are never replaced by member preferences or the first project',()=>{
 const explicit=readLocation(`project=${objectId}&episode=all`,'/videos');
 const prefs={actorId:'a',last:{projectId,episode:'project'},routes:{}};
 assert.deepEqual(rememberedLocation(prefs,'a','/videos',explicit),explicit);
 assert.equal(rememberedLocation(prefs,'other','/videos',readLocation('','/videos')).projectId,null);
 const place={path:'/images',projectId,episode:'project',objectId,revisionId};prefs.routes[routePreferenceKey(place)]=place;
 assert.equal(rememberedLocation(prefs,'a','/images',readLocation('','/images')).revisionId,revisionId);
});
test('ambiguous, malformed and orphaned deep links fail closed',()=>{
 for(const search of [`project=${projectId}&project=${objectId}`,`project=${projectId}&object=${objectId}&document=${revisionId}`,`project=${projectId}&revision=${revisionId}`,`object=${objectId}`,`project=unknown`,`project=${projectId}&episode=`]) assert.throws(()=>readLocation(search),/^Error: NAV_/);
 assert.throws(()=>readLocation('', '/unknown'),/NAV_ROUTE_MISMATCH/);
 assert.equal(readLocation(`project=${projectId}&document=${objectId}`,'/').objectId,objectId);
});
