import { wakeWorkspaceQueue } from './workspace-queue.mjs';
import {visualPrepSchema,visualPrepCommands,visualPrepQueries,validateVisualPrepCommand,validateVisualPrepQuery,executeVisualPrep,queryVisualPrep} from './visual-prep.mjs';
import {storyRouteSchema,storyRouteCommands,storyRouteQueries,validateStoryRouteCommand,validateStoryRouteQuery,executeStoryRoute,queryStoryRoute,registerDefaultStoryRoutes,registerDefaultStoryDocument,registerStoryCandidate,migrateStoryRoutes,assertStoryPlanTargets} from './story-routes.mjs';
import {mediaInputCommands,mediaInputQueries,validateMediaInputCommand,validateMediaInputQuery,executeMediaInput,queryMediaInput} from './media-input.mjs';
import {productionCommands,productionQueries,validateProductionCommand,validateProductionQuery,executeProduction,queryProduction,productionGenerationAuthority} from './production.mjs';
import {documentTrashCommands,documentTrashQueries,validateDocumentTrashCommand,validateDocumentTrashQuery,executeDocumentTrash,queryDocumentTrash,assertDocumentWritable,assertDocumentGeneration} from './document-trash.mjs';
import {creationPlanSchema,creationPlanCommands,creationPlanQueries,validateCreationPlanCommand,validateCreationPlanQuery,executeCreationPlan,queryCreationPlan} from './creation-plan.mjs';
import {writingSourceSchema} from './writing-sources.mjs';
import { discussionSchema, validateDiscussionRequest, discussionOperation } from './discussion.mjs';
import { revisionNameSchema, revisionNameCommands, validateRevisionNameCommand, migrateRevisionNames, revisionName, renameRevisionName } from './revision-names.mjs';
import { reuseSchema,reuseQueries,validateReuseCommand,checkReuseSource,executeReuse,validateReuseQuery,queryReuse,restoredReuseSources } from './media-reuse.mjs';
import { editSchema,editCommands,editQueries,validateEditCommand,validateEditQuery,executeEdit,queryEdit } from './edit-plan.mjs';
import { audioSchema,audioCommands,audioQueries,validateAudioCommand,validateAudioQuery,executeAudio,queryAudio } from './audio.mjs';
import { localAudioSchema,validateLocalAudioCommand,checkLocalAudioBytes,executeLocalAudio,validateLocalAudioQuery,queryLocalAudio,localAudioQueries } from './local-audio.mjs';
import { videoSchema,videoCommands,videoQueries,validateVideoCommand,validateVideoQuery,executeVideo,queryVideo } from './video.mjs';
import { localImageSchema,validateLocalImageCommand,executeLocalImage,validateLocalImageQuery,queryLocalImage,localImageQueries,checkLocalBytes } from './local-images.mjs';
import { mediaSchema,mediaCommands,mediaQueries,validateMediaCommand,validateMediaQuery,executeMedia,queryMedia } from './media.mjs';
import { avSchema,avCommands,avQueries,validateAVCommand,validateAVQuery,executeAV,queryAV } from './audiovisual.mjs';
import { shotSchema, shotCommands, shotQueries, validateShotCommand, validateShotQuery, executeShot, queryShot } from './shots.mjs';
import { controlSchema, controlCommands, controlQueries, validateControlCommand, validateControlQuery, validateControlPermissions, validateExecutionPolicy, authorizePersistentAgent, authorizeControl, executeControl, queryControl } from './control.mjs';
import { controlledCommands, validateControlledCommand, executeControlled, queryDispatch, authorizeControlled } from './execution-control.mjs';
import { executionSchema, executionCommands, executionQueries, validateExecutionCommand, validateExecutionQuery, authorizeExecution, executeExecution, queryExecution, executionResponse } from './execution.mjs';
import { createHmac } from 'node:crypto';
import { candidateSchema, candidateQueries, validateAgentBinding, validateAgentCall, authorizeAgent, validateCandidateCommand, executeCandidate, validateCandidateQuery, queryCandidate } from './candidates.mjs';
import { contextSchema, contextQueries, validateContextCommand, validateContextQuery, executeContext, queryContext } from './context.mjs';
import { collaborationSchema, preserveConflict, conflictResult, queryConflicts } from './collaboration.mjs';
import { draftSchema, draftCommands, validateDraftCommand, executeDraft, queryDirections } from './drafts.mjs';
import { bindStore } from './content-store.mjs';
import { queryOrganization } from './organization.mjs';
import { creationSchema, creationCommands, creationQueries, validateCreationCommand, validateCreationQuery, executeCreation, queryCreation } from './creation.mjs';
import { importSchema, importQueries, validateImportCommand, validateImportQuery, executeImport, queryImport } from './imports.mjs';
import { newId, fail, plain, keys, id, name, number, canonical, hash } from './contracts.mjs';
import { revisionSchema, revisionCommands, revisionQueries, reviewCommands, validateRevisionCommand, validateRevisionQuery, executeRevision, queryRevision } from './revisions.mjs';
import { validateReviewHost, openSession, reenterSession, inspectSession, prepareReview, grantReview, consumeGrant, memberAuthor, token, authorizeHumanReview, recordHumanReview, authorizeMemberAction } from './review.mjs';
export { newId, DomainError } from './contracts.mjs';
import { mkdirSync, existsSync, lstatSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const parents = {
  Episode: [], Document: ['Episode'], Character: [], Location: [], Prop: [],
  Variant: ['Character', 'Location', 'Prop'], Shot: ['Episode'],
  VoiceProfile: ['Character'], AudioCue: ['Episode'], EditPlan: ['Episode'], Asset: []
};
const kinds = Object.keys(parents);
const commands = ['createProject', 'renameProject', 'createObject', 'renameObject'];
function validateCommand(c) {
  if(plain(c)&&storyRouteCommands.includes(c.type))return validateStoryRouteCommand(c);
  if(plain(c)&&documentTrashCommands.includes(c.type))return validateDocumentTrashCommand(c);
  if (plain(c) && mediaInputCommands.includes(c.type))return validateMediaInputCommand(c);
  if (plain(c) && productionCommands.includes(c.type))return validateProductionCommand(c);
  if (plain(c) && creationPlanCommands.includes(c.type))return validateCreationPlanCommand(c);
  if (plain(c) && revisionNameCommands.includes(c.type)) return validateRevisionNameCommand(c);
  if (plain(c) && editCommands.includes(c.type)) return validateEditCommand(c);
  if (plain(c) && c.type==='receiveReusedMedia') return validateReuseCommand(c);
  if (plain(c) && c.type==='receiveLocalAudio') return validateLocalAudioCommand(c);
  if (plain(c) && audioCommands.includes(c.type)) return validateAudioCommand(c);
  if (plain(c) && c.type==='receiveLocalImage') return validateLocalImageCommand(c);
  if (plain(c) && videoCommands.includes(c.type)) return validateVideoCommand(c);
  if (plain(c) && mediaCommands.includes(c.type)) return validateMediaCommand(c);
  if (plain(c) && visualPrepCommands.includes(c.type)) return validateVisualPrepCommand(c);
  if (plain(c) && avCommands.includes(c.type)) return validateAVCommand(c);
  if (plain(c) && shotCommands.includes(c.type)) return validateShotCommand(c);
  if (plain(c) && controlledCommands.includes(c.type)) return validateControlledCommand(c);
  if (plain(c) && controlCommands.includes(c.type)) return validateControlCommand(c);
  if (plain(c) && executionCommands.includes(c.type)) return validateExecutionCommand(c);
  if (plain(c) && c.type === 'submitAgentCandidate') return validateCandidateCommand(c);
  if (plain(c) && c.type === 'createContextSnapshot') return validateContextCommand(c);
  if (plain(c) && draftCommands.includes(c.type)) return validateDraftCommand(c);
  if (plain(c) && creationCommands.includes(c.type)) return validateCreationCommand(c);
  if (plain(c) && c.type === 'importLegacy') return validateImportCommand(c);
  if (plain(c) && revisionCommands.includes(c.type)) return validateRevisionCommand(c);
  const error = 'INVALID_COMMAND';
  keys(c, ['projectId', 'commandId', 'type', 'expectedVersion', 'payload'],
    ['projectId', 'commandId', 'type', 'expectedVersion', 'payload'], error);
  id(c.projectId, error); id(c.commandId, error);
  if (!commands.includes(c.type)) fail(error);
  if (c.type.startsWith('create')) { if (c.expectedVersion !== null) fail(error); }
  else { number(c.expectedVersion, error); if (c.expectedVersion === null) fail(error); }
  const p = c.payload;
  if (c.type.endsWith('Project')) keys(p, ['name'], ['name'], error);
  if (c.type === 'createObject') {
    keys(p, ['kind', 'name', 'displayNumber', 'parentId'], ['kind', 'name'], error);
    if (!kinds.includes(p.kind)) fail(error);
    if (Object.hasOwn(p, 'parentId') && p.parentId !== null) id(p.parentId, error);
  }
  if (c.type === 'renameObject') {
    keys(p, ['objectId', 'name', 'displayNumber'], ['objectId', 'name'], error);
    id(p.objectId, error);
  }
  name(p.name, error);
  if (Object.hasOwn(p, 'displayNumber')) number(p.displayNumber, error);
  return hash(canonical(c));
}
function validateQuery(q) {
  if(plain(q)&&storyRouteQueries.includes(q.type))return validateStoryRouteQuery(q);
  if(plain(q)&&documentTrashQueries.includes(q.type))return validateDocumentTrashQuery(q);
  if (plain(q) && editQueries.includes(q.type)) return validateEditQuery(q);
  if (plain(q) && localAudioQueries.includes(q.type)) return validateLocalAudioQuery(q);
  if (plain(q) && audioQueries.includes(q.type)) return validateAudioQuery(q);
  if (plain(q) && reuseQueries.includes(q.type)) return validateReuseQuery(q);
  if (plain(q) && visualPrepQueries.includes(q.type)) return validateVisualPrepQuery(q);
  if (plain(q) && localImageQueries.includes(q.type)) return validateLocalImageQuery(q);
  if (plain(q) && videoQueries.includes(q.type)) return validateVideoQuery(q);
  if (plain(q) && mediaQueries.includes(q.type)) return validateMediaQuery(q);
  if (plain(q) && avQueries.includes(q.type)) return validateAVQuery(q);
  if (plain(q) && shotQueries.includes(q.type)) return validateShotQuery(q);
  if (plain(q) && controlQueries.includes(q.type)) return validateControlQuery(q);
  if (plain(q) && executionQueries.includes(q.type)) return validateExecutionQuery(q);
  if (plain(q) && candidateQueries.includes(q.type)) return validateCandidateQuery(q);
  if (plain(q) && mediaInputQueries.includes(q.type))return validateMediaInputQuery(q);
  if (plain(q) && productionQueries.includes(q.type))return validateProductionQuery(q);
  if (plain(q) && creationPlanQueries.includes(q.type))return validateCreationPlanQuery(q);
  if (plain(q) && contextQueries.includes(q.type)) return validateContextQuery(q);
  if (plain(q) && creationQueries.includes(q.type)) return validateCreationQuery(q);
  if (plain(q) && importQueries.includes(q.type)) return validateImportQuery(q);
  if (plain(q) && revisionQueries.includes(q.type)) return validateRevisionQuery(q);
  const error = 'INVALID_QUERY';
  const allowed = {
    workspaceOverview: ['branchId'], workspaceReading: ['branchId'],
    workspaceDocument: ['branchId', 'objectId'],
    project: [], object: ['objectId'], objects: ['kind', 'parentId', 'after', 'limit'],
    events: ['after', 'limit']
  };
  if (!plain(q) || !Object.hasOwn(allowed, q.type)) fail(error);
  keys(q, ['projectId', 'type', ...allowed[q.type]], ['projectId', 'type'], error);
  id(q.projectId, error);
  if (q.type === 'object') id(q.objectId, error);
  if (q.type === 'workspaceDocument') { id(q.objectId, error); id(q.branchId, error); }
  if (['workspaceOverview','workspaceReading'].includes(q.type)) id(q.branchId, error);
  if (Object.hasOwn(q, 'kind') && !kinds.includes(q.kind)) fail(error);
  if (Object.hasOwn(q, 'parentId')) id(q.parentId, error);
  if (Object.hasOwn(q, 'after')) {
    if (q.type === 'objects') id(q.after, error);
    else if (!Number.isSafeInteger(q.after) || q.after < 0) fail(error);
  }
  if (Object.hasOwn(q, 'limit') && (!Number.isSafeInteger(q.limit) || q.limit < 1 || q.limit > 200)) fail(error);
}
function safePath(path, directory = false) {
  // SQLite may remove a sidecar when its last connection closes. Observe once;
  // lstat still rejects dangling links, and only absence is allowed here.
  let stat;
  try { stat = lstatSync(path); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  if (stat.isSymbolicLink() || (directory ? !stat.isDirectory() : !stat.isFile())) fail('UNSAFE_STORAGE_PATH');
}
export const schema = `
CREATE TABLE projects (
  singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
  id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, version INTEGER NOT NULL CHECK(version > 0)
) STRICT;
CREATE TABLE objects (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
  kind TEXT NOT NULL, name TEXT NOT NULL, display_number INTEGER,
  parent_id TEXT, version INTEGER NOT NULL CHECK(version > 0),
  UNIQUE(project_id, id),
  FOREIGN KEY(project_id, parent_id) REFERENCES objects(project_id, id)
) STRICT;
CREATE TABLE receipts (
  command_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, result TEXT NOT NULL
) STRICT;
CREATE TABLE events (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT, command_id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id),
  type TEXT NOT NULL, subject_id TEXT NOT NULL, result TEXT NOT NULL
) STRICT;
PRAGMA user_version = 1;`;

// Local command boundary. Only the separately configured review host can mint approvals.
// The configured root belongs to the application; command payloads never accept file paths.
export class Core {
  #reviewHost;
  constructor(root, reviewHost) {
    validateReviewHost(reviewHost);
    this.#reviewHost = reviewHost ? { members: structuredClone(reviewHost.members), confirm: reviewHost.confirm } : undefined;
    if (typeof root !== 'string' || !root.trim()) fail('INVALID_STORAGE_ROOT');
    this.root = resolve(root);
  }
  #open(projectId, create, readOnly = false) {
    const directory = join(this.root, projectId);
    const path = join(directory, 'metadata.sqlite');
    safePath(this.root, true); safePath(directory, true); safePath(path);
    for (const suffix of ['-wal', '-shm', '-journal']) safePath(path + suffix);
    if (!create && !existsSync(path)) fail('PROJECT_NOT_FOUND');
    if (create) mkdirSync(directory, { recursive: true });
    const db = new DatabaseSync(path, { readOnly });
    try {
      db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;');
      let version = db.prepare('PRAGMA user_version').get().user_version;
      if (version === 0 && create) {
        db.exec('BEGIN IMMEDIATE');
        try {
          // Another process may have initialized the file while this one waited.
          version = db.prepare('PRAGMA user_version').get().user_version;
          if (version === 0) {
            if (db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").get().n) {
              fail('UNSUPPORTED_SCHEMA');
            }
            db.exec(schema + revisionSchema + importSchema + creationSchema + draftSchema + collaborationSchema + contextSchema + candidateSchema + executionSchema + controlSchema + shotSchema + avSchema + mediaSchema + localImageSchema + videoSchema + audioSchema + localAudioSchema + editSchema + reuseSchema + discussionSchema + revisionNameSchema + writingSourceSchema + creationPlanSchema + storyRouteSchema + visualPrepSchema);
          } else if (![1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24].includes(version)) fail('UNSUPPORTED_SCHEMA');
          db.exec('COMMIT');
        } catch (error) { db.exec('ROLLBACK'); throw error; }
        db.exec('PRAGMA journal_mode=WAL');
      } else if (![1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24].includes(version)) fail('UNSUPPORTED_SCHEMA');
      // Additive local schema upgrade; never import donor data or rewrite P0a receipts.
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 1) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner = db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if (owner && owner.id !== projectId) fail('PROJECT_MISMATCH');
          if (db.prepare('PRAGMA user_version').get().user_version === 1) db.exec(revisionSchema);
          db.exec('COMMIT');
        } catch (error) { db.exec('ROLLBACK'); throw error; }
      }
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 2) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner = db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if (owner && owner.id !== projectId) fail('PROJECT_MISMATCH');
          if (db.prepare('PRAGMA user_version').get().user_version === 2) db.exec(importSchema);
          db.exec('COMMIT');
        } catch (error) { db.exec('ROLLBACK'); throw error; }
      }
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 3) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner = db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if (owner && owner.id !== projectId) fail('PROJECT_MISMATCH');
          if (db.prepare('PRAGMA user_version').get().user_version === 3) db.exec(creationSchema);
          db.exec('COMMIT');
        } catch (error) { db.exec('ROLLBACK'); throw error; }
      }
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 4) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if(owner && owner.id!==projectId) fail('PROJECT_MISMATCH');
          if(db.prepare('PRAGMA user_version').get().user_version===4) db.exec(draftSchema);
          db.exec('COMMIT');
        } catch(error) { db.exec('ROLLBACK');throw error; }
      }
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 5) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if(owner && owner.id!==projectId) fail('PROJECT_MISMATCH');
          if(db.prepare('PRAGMA user_version').get().user_version===5) db.exec(collaborationSchema);
          db.exec('COMMIT');
        } catch(error) { db.exec('ROLLBACK');throw error; }
      }
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 6) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if(owner && owner.id!==projectId) fail('PROJECT_MISMATCH');
          if(db.prepare('PRAGMA user_version').get().user_version===6) db.exec(contextSchema);
          db.exec('COMMIT');
        } catch(error) { db.exec('ROLLBACK');throw error; }
      }
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 7) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if(owner && owner.id!==projectId) fail('PROJECT_MISMATCH');
          if(db.prepare('PRAGMA user_version').get().user_version===7) db.exec(candidateSchema);
          db.exec('COMMIT');
        } catch(error) { db.exec('ROLLBACK');throw error; }
      }
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 8) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if(owner && owner.id!==projectId) fail('PROJECT_MISMATCH');
          if(db.prepare('PRAGMA user_version').get().user_version===8) db.exec(executionSchema);
          db.exec('COMMIT');
        } catch(error) { db.exec('ROLLBACK');throw error; }
      }
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 9) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if(owner && owner.id!==projectId) fail('PROJECT_MISMATCH');
          if(db.prepare('PRAGMA user_version').get().user_version===9) db.exec(controlSchema);
          db.exec('COMMIT');
        } catch(error) { db.exec('ROLLBACK');throw error; }
      }
      if (!readOnly && db.prepare('PRAGMA user_version').get().user_version === 10) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();
          if(owner && owner.id!==projectId) fail('PROJECT_MISMATCH');
          if(db.prepare('PRAGMA user_version').get().user_version===10) db.exec(shotSchema);
          db.exec('COMMIT');
        } catch(error) { db.exec('ROLLBACK');throw error; }
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===11){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===11)db.exec(avSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===12){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===12)db.exec(mediaSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===13){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===13)db.exec(localImageSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===14){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===14)db.exec(videoSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===15){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===15)db.exec(audioSchema + localAudioSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===16){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===16)db.exec(editSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===17){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===17)db.exec(reuseSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===18){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===18)db.exec(discussionSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===19){
        db.exec('BEGIN IMMEDIATE');
        try{
          const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');
          if(db.prepare('PRAGMA user_version').get().user_version===19){db.exec(revisionNameSchema);migrateRevisionNames(db,projectId);}
          db.exec('COMMIT');
        }catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===20){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===20)db.exec(writingSourceSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===21){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===21)db.exec(creationPlanSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===22){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===22){db.exec(storyRouteSchema);migrateStoryRoutes(db);}db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      if(!readOnly && db.prepare('PRAGMA user_version').get().user_version===23){
        db.exec('BEGIN IMMEDIATE');try{const owner=db.prepare('SELECT id FROM projects WHERE singleton=1').get();if(owner&&owner.id!==projectId)fail('PROJECT_MISMATCH');if(db.prepare('PRAGMA user_version').get().user_version===23)db.exec(visualPrepSchema);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      }
      bindStore(db, join(directory, 'blobs'));
      return db;
    } catch (error) { db.close(); throw error; }
  }
  #project(db, projectId) {
    const row = db.prepare('SELECT id AS projectId, name, version FROM projects WHERE singleton=1').get();
    if (!row) fail('PROJECT_NOT_FOUND');
    if (row.projectId !== projectId) fail('PROJECT_MISMATCH');
    return { ...row };
  }
  #object(db, objectId, projectId) {
    const row = db.prepare(`SELECT id AS objectId, project_id AS projectId, kind, name,
      display_number AS displayNumber, parent_id AS parentId, version FROM objects WHERE id=? AND project_id=?`).get(objectId, projectId);
    if (!row) fail('OBJECT_NOT_FOUND');
    return { ...row };
  }
  #version(row, expected) {
    if (row.version !== expected) fail('VERSION_CONFLICT', { currentVersion: row.version });
  }
  #reviewTransaction(projectId, operation) {
    id(projectId, 'INVALID_COMMAND');
    if (!this.#reviewHost) fail('TRUSTED_REVIEW_ONLY');
    const db = this.#open(projectId, false);
    try {
      db.exec('BEGIN IMMEDIATE');
      try {
        this.#project(db, projectId);
        const result = operation(db);
        db.exec('COMMIT'); return result;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    } finally { db.close(); }
  }
  openReviewSession(projectId, actorId) {
    return this.#reviewTransaction(projectId, db => openSession(db, this.#reviewHost, actorId));
  }
  reenterReviewSession(projectId, actorId) {
    return this.#reviewTransaction(projectId, db => reenterSession(db, this.#reviewHost, actorId));
  }
  inspectReviewSession(projectId, sessionToken) {
    return this.#reviewTransaction(projectId, db => inspectSession(db, this.#reviewHost, sessionToken));
  }
  async confirmReview(command, sessionToken) {
    // Freeze the intent before crossing an asynchronous user-confirmation boundary.
    const frozen = structuredClone(command);
    const view = this.#reviewTransaction(frozen.projectId, db => prepareReview(db, frozen, sessionToken));
    const viewHash = hash(canonical(view)), challenge = token().slice(0,12);
    const answer = await this.#reviewHost.confirm(structuredClone(view), challenge);
    if (answer !== challenge) fail('REVIEW_DECLINED');
    return this.#reviewTransaction(frozen.projectId, db => grantReview(db, frozen, sessionToken, viewHash));
  }
  // Trusted controller intent only; this cannot edit manuscript facts.
  executeCreationControlIntent(command,sessionToken){if(!['recordCreationRequest','recordProductionGenerationStop'].includes(command?.type))fail('INVALID_CONTROL_COMMAND');return this.#execute(structuredClone(command),sessionToken,undefined,undefined,undefined,undefined,undefined,true);}
  execute(command) {
    return this.#execute(command);
  }
  // Trusted human application assembly only; never install this in Agent tools.
  humanReviewHost(permissions) {
    if(!this.#reviewHost)fail('TRUSTED_REVIEW_ONLY');
    keys(permissions,['projectId','branchId','actorId','actions'],['projectId','branchId','actorId','actions']);
    for(const key of ['projectId','branchId','actorId'])id(permissions[key]);
    if(!this.#reviewHost.members.some(m=>m.actorId===permissions.actorId&&m.uid===process.getuid()))fail('NOT_PROJECT_MEMBER');
    if(!Array.isArray(permissions.actions)||permissions.actions.some(a=>!reviewCommands.includes(a)))fail('ACTION_NOT_ALLOWED');
    const frozen=structuredClone(permissions);
    return Object.freeze({
      prepare:(command,sessionToken)=>this.#reviewTransaction(command.projectId,db=>{
        authorizeHumanReview(db,command,{permissions:frozen,sessionToken});return prepareReview(db,command,sessionToken);
      }),
      execute:(command,sessionToken,viewHash)=>{
        if(!reviewCommands.includes(command.type))fail('INVALID_REVIEW_ACTION');
        return this.#execute(structuredClone(command),undefined,undefined,undefined,undefined,undefined,{permissions:frozen,sessionToken,viewHash});
      }
    });
  }
  // Trusted application assembly only. Browser and Agent surfaces never receive
  // claim/observe. An already-dispatched result must survive member expiry.
  discussionHost() {
    const invoke=(operation,request,sessionToken)=>{
      validateDiscussionRequest(operation,request);const input=structuredClone(request),readOnly=operation==='list'||operation==='read'||operation==='replay';
      const db=this.#open(input.projectId,false,operation==='replay');
      try {
        db.exec(readOnly?'BEGIN':'BEGIN IMMEDIATE');
        try {this.#project(db,input.projectId);const result=discussionOperation(db,operation,input,sessionToken);db.exec('COMMIT');return result;}
        catch(error){db.exec('ROLLBACK');throw error;}
      } finally {db.close();}
    };
    return Object.freeze({prepare:(input,sessionToken)=>invoke('prepare',input,sessionToken),replay:(input,sessionToken)=>invoke('replay',input,sessionToken),list:(input,sessionToken)=>invoke('list',input,sessionToken),read:(input,sessionToken)=>invoke('read',input,sessionToken),claim:input=>invoke('claim',input),observe:input=>invoke('observe',input)});
  }
  // Host config selects member actions; the caller cannot supply an actor.
  // Keep this capability with the human controller, never in agent tools.
  controlHost(permissions) {
    validateControlPermissions(permissions);const frozen=structuredClone(permissions);
    return Object.freeze({execute:(command,sessionToken)=>{
      if(!plain(command)||!controlCommands.includes(command.type))fail('INVALID_CONTROL_COMMAND');
      return this.#execute(structuredClone(command),undefined,undefined,undefined,{permissions:frozen,sessionToken});
    }});
  }
  // A trusted local scheduler capability; do not give this host to executors.
  executionHost(control) {
    if(typeof control!=='function')fail('TRUSTED_EXECUTION_HOST_REQUIRED');
    const hostSecret=token();
    return Object.freeze({execute:(command,leaseKey)=>{
      if(!plain(command)||!executionCommands.includes(command.type))fail('INVALID_EXECUTION_COMMAND');
      validateExecutionCommand(command);
      const claimKey=command.type==='claimExecutionWork'?createHmac('sha256',hostSecret).update(command.commandId).digest('hex'):null;
      if(claimKey!==null&&(typeof claimKey!=='string'||!/^[a-f0-9]{64}$/.test(claimKey)))fail('INVALID_EXECUTION_OWNERSHIP');
      return this.#execute(structuredClone(command),undefined,undefined,{control,leaseKey,claimKey});
    }});
  }
  controlledExecutionHost(policy) {
    validateExecutionPolicy(policy);const frozen=structuredClone(policy),hostSecret=token();
    const host=(leaseKey,extra={})=>({control:frozen,leaseKey,claimKey:null,...extra});
    return Object.freeze({execute:(command,leaseKey)=>{
      if(!plain(command)||![...executionCommands,...controlledCommands.filter(x=>!['admitControlledSubmission','launchControlledSubmission'].includes(x))].includes(command.type))fail('INVALID_EXECUTION_COMMAND');
      validateCommand(command);
      if(['stageExecutionArtifact','completeExecutionAttempt','failExecutionAttempt'].includes(command.type))fail('CONTROLLED_RESULT_BOUNDARY_REQUIRED');
      const claimKey=command.type==='claimExecutionWork'?createHmac('sha256',hostSecret).update(command.commandId).digest('hex'):null;
      return this.#execute(structuredClone(command),undefined,undefined,host(leaseKey,{claimKey}));
    },observeMedia:(command,bytes)=>{
      if(command?.type!=='observeControlledResult'||!Buffer.isBuffer(bytes)||bytes.length>(frozen.responsibility==='video'&&frozen.executor.id==='bailian-wan'&&frozen.executor.version==='2'?64:16)*1024*1024)fail('INVALID_MEDIA_REQUEST');
      return this.#execute(structuredClone(command),undefined,undefined,host(undefined,{mediaBytes:Buffer.from(bytes)}));
    },submit:(command,leaseKey,launch)=>{
      if(command?.type!=='admitControlledSubmission'||typeof launch!=='function')fail('INVALID_CONTROLLED_COMMAND');
      const admitted=this.#execute(structuredClone(command),undefined,undefined,host(leaseKey));
      if(admitted.replayed)return admitted;
      return this.#execute({...structuredClone(command),commandId:newId(),type:'launchControlledSubmission'},undefined,undefined,host(leaseKey,{launch}));
    }});
  }
  // Trusted host construction only. Pass the returned call surface, never Core,
  // a controller factory, storage paths or review capabilities, to an adapter.
  agentTools(binding, control) {
    validateAgentBinding(binding);
    if(typeof control!=='function')validateExecutionPolicy(control);
    const agent={binding:structuredClone(binding),...(typeof control==='function'?{control}:{policy:structuredClone(control),creatorDirect:true})};
    return Object.freeze({call:raw=>{
      const c=validateAgentCall(raw,agent.binding),b=agent.binding;
      if(c.tool==='submitCandidate')return this.#execute({projectId:b.projectId,commandId:c.arguments.requestId,
        type:'submitAgentCandidate',expectedVersion:null,payload:{output:c.arguments.output,sources:c.arguments.sources}},undefined,agent);
      const q=c.tool==='readContext'?{projectId:b.projectId,type:'rebuildContext',snapshotId:b.snapshotId}:
        {projectId:b.projectId,type:'agentCandidate',candidateId:c.arguments.candidateId};
      return this.#query(q,undefined,agent,c.tool);
    }});
  }
  // Trusted host-only access check for an in-flight result with no candidate ID.
  // The tool surface remains the original call-only capability.
  authorizeAgentTool(binding,policy,tool) {
    validateAgentBinding(binding);validateExecutionPolicy(policy);
    const db=this.#open(binding.projectId,false);
    try{db.exec('BEGIN');this.#project(db,binding.projectId);authorizeAgent(db,{binding,policy},tool);return true;}finally{db.close();}
  }
  creatorBudget(binding,policy) {
    validateAgentBinding(binding);validateExecutionPolicy(policy);const db=this.#open(binding.projectId,false);
    try{this.#project(db,binding.projectId);const agent={binding,policy},authorization=authorizeAgent(db,agent,'readContext'),checked=authorizePersistentAgent(db,policy,binding,authorization.snapshot,'readContext'),used=db.prepare('SELECT payload FROM agent_candidates WHERE object_id=?').all(binding.documentId).filter(r=>{const p=JSON.parse(r.payload);return p.binding.toolId===binding.toolId&&p.basis.policy?.authorizationId===policy.authorizationId;}).length;return {used,limit:checked.current.rule.maxIterations,remaining:Math.max(0,checked.current.rule.maxIterations-used),writeBlocked:used>=checked.current.rule.maxIterations?'CONTROL_ITERATION_LIMIT':null};}finally{db.close();}
  }
  executeHumanOrganization(command, sessionToken) {
    if(!plain(command)||!['renameProject','orderEpisode','organizeDocument','createDocument','createEpisode',...documentTrashCommands].includes(command.type))fail('INVALID_HUMAN_EDIT');
    if(typeof sessionToken!=='string'||!/^[a-f0-9]{64}$/.test(sessionToken))fail('INVALID_MEMBER_SESSION');
    return this.#execute(command,sessionToken);
  }
  executeHumanRevision(command, sessionToken) {
    if (!plain(command) || !['createRevision','createShot',...visualPrepCommands.filter(t=>t!=='receiveVisualPrepImage'),...storyRouteCommands,...productionCommands,...mediaInputCommands,...creationPlanCommands,...revisionNameCommands,...draftCommands,...avCommands,...mediaCommands,...videoCommands,...audioCommands,...editCommands].includes(command.type)) fail('INVALID_HUMAN_EDIT');
    if (typeof sessionToken !== 'string' || !/^[a-f0-9]{64}$/.test(sessionToken)) fail('INVALID_MEMBER_SESSION');
    return this.#execute(command, sessionToken);
  }
  executeGeneratedProduction(command,sessionToken,generationId) {
    if(!plain(command)||!['recordProductionRequest','recordProductionHandoff','createAVReference','createShot','createAVPlan','saveAVRevision'].includes(command.type))fail('INVALID_GENERATED_PRODUCTION_COMMAND');
    id(generationId);return this.#execute(structuredClone(command),sessionToken,undefined,undefined,undefined,undefined,undefined,false,generationId);
  }
  receiveReusedMedia(command,sessionToken,source) {
    validateReuseCommand(command);checkReuseSource(command,source);
    if(typeof sessionToken!=='string'||!/^[a-f0-9]{64}$/.test(sessionToken))fail('INVALID_MEMBER_SESSION');
    return this.#execute(structuredClone(command),sessionToken,undefined,undefined,undefined,source);
  }
  reuseSources(projectId) {const db=this.#open(projectId,false);try{this.#project(db,projectId);return restoredReuseSources(db);}finally{db.close();}}
  receiveLocalAudio(command, sessionToken, bytes) {
    validateLocalAudioCommand(command);
    if(typeof sessionToken!=='string'||!/^[a-f0-9]{64}$/.test(sessionToken))fail('INVALID_MEMBER_SESSION');
    checkLocalAudioBytes(command,bytes);
    return this.#execute(structuredClone(command),sessionToken,undefined,undefined,undefined,Buffer.from(bytes));
  }
  receiveLocalImage(command, sessionToken, bytes) {
    validateLocalImageCommand(command);
    if(typeof sessionToken!=='string'||!/^[a-f0-9]{64}$/.test(sessionToken))fail('INVALID_MEMBER_SESSION');
    checkLocalBytes(command,bytes);
    return this.#execute(structuredClone(command),sessionToken,undefined,undefined,undefined,Buffer.from(bytes));
  }
  receiveVisualPrepImage(command, sessionToken, bytes) {
    validateVisualPrepCommand(command);
    if(command.type!=='receiveVisualPrepImage'||typeof sessionToken!=='string'||!/^[a-f0-9]{64}$/.test(sessionToken))fail('INVALID_MEMBER_SESSION');
    if(!Buffer.isBuffer(bytes)||bytes.length>8*1024*1024||hash(bytes)!==command.payload.contentHash)fail('INVALID_VISUAL_PREP_IMAGE');
    return this.#execute(structuredClone(command),sessionToken,undefined,undefined,undefined,Buffer.from(bytes));
  }
  #execute(command, sessionToken, agent, executionHost, controlHost, localBytes, humanReview, creationControlIntent=false,generationId=null) {
    let fingerprint = validateCommand(command);
    const { projectId, commandId, type, expectedVersion, payload: p } = command;
    if(storyRouteCommands.includes(type)&&sessionToken===undefined)fail('TRUSTED_HUMAN_EDIT_REQUIRED');
    if(type==='recordProductionGenerationStop'&&!creationControlIntent)fail('TRUSTED_CONTROL_ONLY');
    if(type==='recordProductionRequest'&&p.generationId!==undefined&&p.generationId!==generationId)fail('GENERATED_PRODUCTION_CAPABILITY_REQUIRED');
    if(mediaInputCommands.includes(type)&&sessionToken===undefined)fail('TRUSTED_HUMAN_EDIT_REQUIRED');
    if(productionCommands.includes(type)&&sessionToken===undefined)fail('TRUSTED_HUMAN_EDIT_REQUIRED');
    if(documentTrashCommands.includes(type)&&sessionToken===undefined)fail('TRUSTED_HUMAN_EDIT_REQUIRED');
    if(revisionNameCommands.includes(type)&&sessionToken===undefined)fail('TRUSTED_HUMAN_EDIT_REQUIRED');
    if(type==='receiveReusedMedia'&&localBytes===undefined)fail('TRUSTED_REUSE_HOST_REQUIRED');
    if(type==='receiveLocalAudio'&&localBytes===undefined)fail('TRUSTED_LOCAL_AUDIO_HOST_REQUIRED');
    if(visualPrepCommands.includes(type)&&(sessionToken===undefined||type==='receiveVisualPrepImage'&&localBytes===undefined))fail('TRUSTED_HUMAN_EDIT_REQUIRED');
    if(type==='receiveLocalImage'&&localBytes===undefined)fail('TRUSTED_LOCAL_IMAGE_HOST_REQUIRED');
    if(type==='submitAgentCandidate'&&!agent)fail('TRUSTED_AGENT_HOST_REQUIRED',{locator:'command'});
    if([...executionCommands,...controlledCommands].includes(type)&&!executionHost)fail('TRUSTED_EXECUTION_HOST_REQUIRED');
    if(controlCommands.includes(type)&&!controlHost)fail('TRUSTED_CONTROL_HOST_REQUIRED');
    const db = this.#open(projectId, type === 'createProject');
    let committed=false;
    try {
      db.exec('BEGIN IMMEDIATE');
      try {
        // Verify database ownership before returning even a cached response.
        const exists = db.prepare('SELECT id FROM projects WHERE singleton=1').get();
        if (exists && exists.id !== projectId) fail('PROJECT_MISMATCH');
        if (!exists && type !== 'createProject') fail('PROJECT_NOT_FOUND');
        if(type==='recordProductionHandoff'||type==='createShot'&&p.productionOrigin){const requestId=type==='recordProductionHandoff'?p.metadata.requestId:p.productionOrigin.requestId,row=db.prepare('SELECT intent FROM creation_requests WHERE id=?').get(requestId),origin=row&&JSON.parse(row.intent);if(origin?.generationId&&origin.generationId!==generationId)fail('GENERATED_PRODUCTION_CAPABILITY_REQUIRED');}
        const authorization=agent?authorizeAgent(db,agent,'submitCandidate'):null;
        const executionAuthorization=executionHost&&executionCommands.includes(type)?authorizeExecution(db,command,executionHost):null;
        if(executionHost&&controlledCommands.includes(type))authorizeControlled(db,command,executionHost);
        const controller=controlHost?authorizeControl(db,command,controlHost):null;
        if(controller)fingerprint=hash(canonical({fingerprint,actorId:controller.actorId,mode:'human-control'}));
        if(agent)fingerprint=hash(canonical({fingerprint,binding:agent.binding,mode:'agent-candidate'}));
        const reviewer=humanReview?authorizeHumanReview(db,command,humanReview):null;
        if(reviewer)fingerprint=hash(canonical({fingerprint,actorId:reviewer.actorId,mode:'human-review'}));
        // Authenticate even cached human edits. Bind replay to the member, not a
        // renewable credential; never store the session token in an event/receipt.
        const author = sessionToken === undefined ? null : memberAuthor(db,sessionToken);
        if(author)authorizeMemberAction(db,author.actorId,creationControlIntent?'controlAgent':['renameProject','orderEpisode','organizeDocument','renameStoryDocument',...documentTrashCommands].includes(type)?'organize':['createDocument','createEpisode','createStoryDocument'].includes(type)?'createWriting':'edit');
        if(type==='recordProductionGeneration'&&author)for(const action of ['createWriting','controlAgent','executeAgent'])authorizeMemberAction(db,author.actorId,action);
        if(generationId!==null){if(!author)fail('TRUSTED_HUMAN_EDIT_REQUIRED');for(const a of productionGenerationAuthority(db,generationId,author.actorId).authorities)authorizeAgent(db,a,'readContext');}
        if (author) fingerprint = hash(canonical({fingerprint,actorId:author.actorId,mode:creationControlIntent?'human-control-intent':'human-edit',...(generationId?{generationId}:{})}));
        const receipt = db.prepare('SELECT fingerprint, result FROM receipts WHERE command_id=?').get(commandId);
        if (receipt) {
          if (receipt.fingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT');
          const result=conflictResult(JSON.parse(receipt.result));
          if(type==='receiveReusedMedia')queryReuse(db,{type:'reusedMediaBytes',objectId:result.objectId,revisionId:result.revisionId});
          if(type==='receiveLocalAudio')queryLocalAudio(db,{type:'localAudioBytes',objectId:result.objectId,revisionId:result.revisionId});
          if(type==='receiveLocalImage')queryLocalImage(db,{type:'localImageBytes',objectId:result.objectId,revisionId:result.revisionId});
          db.exec('COMMIT');committed=true;
          if(type==='admitControlledSubmission')return {...result,replayed:true};
          return executionHost?executionResponse(db,command,executionHost,result):result;
        }
        if(p.objectId&&!documentTrashCommands.includes(type))assertDocumentWritable(db,p.objectId);
        const actor = reviewCommands.includes(type) ? (humanReview?recordHumanReview(db,command,humanReview,reviewer):consumeGrant(db,command)) : null;
        let result;
        if(storyRouteCommands.includes(type)){result=executeStoryRoute(db,command,author);}
        else if(documentTrashCommands.includes(type)){result=executeDocumentTrash(db,command,author);}
        else if (type === 'createProject') {
          if (exists) fail('PROJECT_EXISTS');
          db.prepare('INSERT INTO projects VALUES (1, ?, ?, 1)').run(projectId, p.name);
          result = this.#project(db, projectId);
        } else if (type === 'renameProject') {
          this.#version(this.#project(db, projectId), expectedVersion);
          db.prepare('UPDATE projects SET name=?, version=version+1 WHERE id=?').run(p.name, projectId);
          result = this.#project(db, projectId);
        } else if (type === 'createObject') {
          const parentId = p.parentId ?? null;
          if (!parentId && ['Shot', 'Variant'].includes(p.kind)) fail('INVALID_PARENT');
          if (parentId) {
            const parent = this.#object(db, parentId, projectId);
            if (!parents[p.kind].includes(parent.kind)) fail('INVALID_PARENT');
          }
          const objectId = newId();
          db.prepare('INSERT INTO objects VALUES (?, ?, ?, ?, ?, ?, 1)').run(
            objectId, projectId, p.kind, p.name, p.displayNumber ?? null, parentId);
          result = this.#object(db, objectId, projectId);
        } else if (editCommands.includes(type)) {
          result=executeEdit(db,command,author,executeRevision);
        } else if (type==='receiveReusedMedia') {
          result=executeReuse(db,command,author,localBytes,executeRevision);
        } else if (type==='receiveLocalAudio') {
          result=executeLocalAudio(db,command,author,localBytes,executeRevision);
        } else if (audioCommands.includes(type)) {
          result=executeAudio(db,command,author,executeRevision);
        } else if (type==='receiveLocalImage') {
          result=executeLocalImage(db,command,author,localBytes,executeRevision);
        } else if (videoCommands.includes(type)) {
          result=executeVideo(db,command,author,executeRevision);
        } else if (mediaCommands.includes(type)) {
          result=executeMedia(db,command,author,executeRevision);
        } else if (visualPrepCommands.includes(type)) {
          result=executeVisualPrep(db,command,author,localBytes);
        } else if (avCommands.includes(type)) {
          result=executeAV(db,command,author,executeRevision);
        } else if (shotCommands.includes(type)) {
          result=executeShot(db,command,author);
        } else if (controlCommands.includes(type)) {
          result=executeControl(db,command,controller);
        } else if ([...executionCommands,...controlledCommands].includes(type)) {
          // Child context/candidate commands use the same transaction and the
          // same validators and receipts as their existing public boundaries.
          const dispatch=(child,childAgent,childHost)=>{
            let fp=validateCommand(child),value;
            if(child.type==='createContextSnapshot') value=executeContext(db,child);
            else if(child.type==='submitAgentCandidate'&&childAgent) {
              const authorized=authorizeAgent(db,childAgent,'submitCandidate');
              fp=hash(canonical({fingerprint:fp,binding:childAgent.binding,mode:'agent-candidate'}));
              value=executeCandidate(db,child,childAgent,authorized);registerStoryCandidate(db,value.candidateId);
            } else if(executionCommands.includes(child.type)&&childHost) {
              const authorized=authorizeExecution(db,child,childHost);
              value=executeExecution(db,child,childHost,authorized,dispatch);
            } else fail('INVALID_COMMAND');
            recordReceipt(db,child,fp,value);return value;
          };
          result=controlledCommands.includes(type)?executeControlled(db,command,executionHost,dispatch):executeExecution(db,command,executionHost,executionAuthorization,dispatch);
        } else if (type === 'submitAgentCandidate') {
          if(agent.creatorDirect){
            const checked=authorizePersistentAgent(db,agent.policy,agent.binding,authorization.snapshot,'submitCandidate');
            if(Buffer.byteLength(p.output.text)>checked.authorization.limits.maxOutputBytes)fail('AUTHORIZATION_OUTPUT_LIMIT');
            const count=db.prepare('SELECT payload FROM agent_candidates WHERE object_id=?').all(agent.binding.documentId).filter(r=>{const x=JSON.parse(r.payload);return x.binding.toolId===agent.binding.toolId&&x.basis.policy?.authorizationId===agent.policy.authorizationId;}).length;
            if(count>=checked.current.rule.maxIterations)fail('CONTROL_ITERATION_LIMIT');
          }
          result = executeCandidate(db,command,agent,authorization);registerStoryCandidate(db,result.candidateId);
        } else if (type === 'createContextSnapshot') {
          result = executeContext(db, command);
        } else if(mediaInputCommands.includes(type)){
          result=executeMediaInput(db,command,author);
        } else if(productionCommands.includes(type)){
          result=executeProduction(db,command,author);
        } else if(creationPlanCommands.includes(type)){
          result=executeCreationPlan(db,command,author);if(result.planId)assertStoryPlanTargets(db,result.planId);
        } else if (revisionNameCommands.includes(type)) {
          result=renameRevisionName(db,projectId,p,author);
        } else if (draftCommands.includes(type)) {
          try {result = executeDraft(db,command,author);} catch(error) {result=preserveConflict(db,command,author,error);}
        } else if (creationCommands.includes(type)) {
          result = executeCreation(db,command);
          if(author)result={...result,operator:author};
        } else if (type === 'importLegacy') {
          result = executeImport(db,command);
        } else if (revisionCommands.includes(type)) {
          try {result = executeRevision(db,command,type === 'createRevision' ? author : actor);} catch(error) {result=preserveConflict(db,command,author,error);}
        } else {
          const current = this.#object(db, p.objectId, projectId);
          this.#version(current, expectedVersion);
          db.prepare('UPDATE objects SET name=?, display_number=?, version=version+1 WHERE id=? AND project_id=?')
            .run(p.name, Object.hasOwn(p, 'displayNumber') ? p.displayNumber : current.displayNumber, p.objectId, projectId);
          result = this.#object(db, p.objectId, projectId);
        }
        if(type==='createBranch')registerDefaultStoryRoutes(db);
        if(type==='createDocument'||type==='createObject'&&p.kind==='Document')registerDefaultStoryDocument(db,result.objectId);
        if(type==='importLegacy')for(const row of db.prepare("SELECT id FROM objects WHERE kind='Document'").all())registerDefaultStoryDocument(db,row.id);
        recordReceipt(db,command,fingerprint,result);
        db.exec('COMMIT');committed=true;
        wakeWorkspaceQueue(this.root,projectId,type,Boolean(controller)&&result.status==='applied');
        if(type==='admitControlledSubmission')return {...result,replayed:false};
        return executionHost?executionResponse(db,command,executionHost,result):conflictResult(result);
      } catch (error) { if(!committed) db.exec('ROLLBACK'); throw error; }
    } finally { db.close(); }
  }
  query(query) {return this.#query(query);}
  queryForMember(query,sessionToken) {
    if(typeof sessionToken!=='string'||!/^[a-f0-9]{64}$/.test(sessionToken))fail('INVALID_MEMBER_SESSION');
    return this.#query(query,sessionToken);
  }
  #query(query,sessionToken,agent,tool) {
    validateQuery(query);
    const { projectId, type } = query;
    const db = this.#open(projectId, false, importQueries.includes(type));
    try {
      db.exec('BEGIN');
      const project = this.#project(db, projectId);
      if(agent)authorizeAgent(db,agent,tool);
      const author=sessionToken===undefined?null:memberAuthor(db,sessionToken);
      if(storyRouteQueries.includes(type))return queryStoryRoute(db,query,author?.actorId);
      if(documentTrashQueries.includes(type))return queryDocumentTrash(db,query);
      if(mediaInputQueries.includes(type))return queryMediaInput(db,query);
      if(productionQueries.includes(type))return queryProduction(db,query);
      if(creationPlanQueries.includes(type))return queryCreationPlan(db,query);
      if (editQueries.includes(type)) return queryEdit(db,query);
      if (localAudioQueries.includes(type)) return queryLocalAudio(db,query);
      if (audioQueries.includes(type)) return queryAudio(db,query);
      if (reuseQueries.includes(type)) return queryReuse(db,query);
      if (visualPrepQueries.includes(type)){if(!author)fail('INVALID_MEMBER_SESSION');return queryVisualPrep(db,query);}
      if (localImageQueries.includes(type)) return queryLocalImage(db,query);
      if (videoQueries.includes(type)) return queryVideo(db,query);
      if (mediaQueries.includes(type)) return queryMedia(db,query);
      if (avQueries.includes(type)) return queryAV(db,query);
      if (shotQueries.includes(type)) return queryShot(db,query);
      if (controlQueries.includes(type)) return queryControl(db,query);
      if (executionQueries.includes(type)) {
        const result=queryExecution(db,query);
        if(type==='executionRun') {
          const basis=result.events.find(e=>e.kind==='createExecutionRun')?.payload.basis;
          if(basis?.schema==='persistent-execution-control/v1')result.executor={schema:'agent-executor/v1',...basis.candidateBasis.policy.executor,capabilities:'consult-adapter-probe'};
          for(const w of result.workItems)for(const a of w.attempts) {
            const runtime=queryDispatch(db,a.attemptId);if(runtime)a.runtime=runtime;
          }
        }
        return result;
      }
      if (candidateQueries.includes(type)) return queryCandidate(db,query,agent?.binding);
      if (contextQueries.includes(type)) return queryContext(db,query);
      if (['workspaceOverview','workspaceReading'].includes(type)) return queryOrganization(db,query,project);
      if (type === 'workspaceDocument') {
        const document = queryCreation(db,{projectId,type:'document',objectId:query.objectId});
        const rq = type => queryRevision(db,{...query,type});
        const revisions=rq('revisions').map(r=>({...r,...revisionName(db,projectId,query.objectId,r.revisionId)}));
        const references=[...new Map(revisions.flatMap(r=>r.inputs).map(input=>[input.revisionId,input])).values()];
        const revisionSources=references.map(input=>({objectId:input.objectId,...revisionName(db,projectId,input.objectId,input.revisionId)}));
        return {project,document,episode:document.episodeId ? queryCreation(db,{projectId,type:'episode',objectId:document.episodeId}) : null,
          directions:queryDirections(db,query.branchId,query.objectId,author?.actorId),conflicts:queryConflicts(db,query.objectId,author?.actorId),branch:rq('branch'),state:rq('branchObject'),revisions,revisionSources,reviews:rq('reviewHistory'),selections:rq('selectionHistory')};
      }
      if (importQueries.includes(type)) return queryImport(db,query);
      if (creationQueries.includes(type)) return queryCreation(db,query);
      if (revisionQueries.includes(type)) return queryRevision(db,query);
      if (type === 'project') return project;
      if (type === 'object') return this.#object(db, query.objectId, projectId);
      if (type === 'events') return db.prepare(`SELECT sequence, command_id AS commandId, type,
        subject_id AS subjectId, result FROM events WHERE sequence > ? ORDER BY sequence LIMIT ?`)
        .all(query.after ?? 0, query.limit ?? 100)
        .map(row => ({ ...row, projectId, result: JSON.parse(row.result) }));
      if (query.parentId) this.#object(db, query.parentId, projectId);
      return db.prepare(`SELECT id AS objectId, project_id AS projectId, kind, name,
        display_number AS displayNumber, parent_id AS parentId, version FROM objects
        WHERE project_id=? AND id > ? AND (? IS NULL OR kind=?) AND (? IS NULL OR parent_id=?)
        ORDER BY id LIMIT ?`).all(projectId, query.after ?? '', query.kind ?? null, query.kind ?? null,
          query.parentId ?? null, query.parentId ?? null, query.limit ?? 100).map(row => ({ ...row }));
    } finally { db.close(); }
  }
}
function recordReceipt(db,command,fingerprint,result) {
  const json=JSON.stringify(result);
  db.prepare('INSERT INTO receipts VALUES (?, ?, ?)').run(command.commandId,fingerprint,json);
  db.prepare('INSERT INTO events(command_id, type, subject_id, result) VALUES (?, ?, ?, ?)')
    .run(command.commandId,command.type,result.objectId??command.projectId,json);
}
