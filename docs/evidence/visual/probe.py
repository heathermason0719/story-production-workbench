"""Offline API/queue probes; synthetic fixtures only, source imported from isolated copy."""
import os, sys, json, tempfile, threading, time, io, sqlite3
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, '/private/tmp/visual-audit/source')
os.environ['DATA_ROOT_OVERRIDE'] = tempfile.mkdtemp(prefix='visual_probe_', dir='/private/tmp')
os.environ['MOCK_MODE'] = 'true'
from fastapi.testclient import TestClient
from backend import main as M, db as D, project_meta as PM, job_queue as Q
from backend.project_env import set_project_env_context, clear_project_env_context
from backend.services.image_gen import _save_image_job_done
RESULTS=[]
def report(name, **facts):
    RESULTS.append({'probe':name, **facts}); print(json.dumps(RESULTS[-1],ensure_ascii=False),flush=True)
def upload(c, fixture, filename='audit.json'):
    b = fixture if isinstance(fixture, bytes) else json.dumps(fixture,ensure_ascii=False).encode()
    r=c.post('/api/scripts/upload',files={'file':(filename,b,'application/json')})
    assert r.status_code==200, r.text
    return r.json()['data']['script_id']
def query(sid,sql,args=()):
    with D.db(sid) as db:return [dict(r) for r in db.execute(sql,args)]
def insertjob(sid,status='queued',kind='image_pending',payload=None,target=1):
    with D.db(sid) as db:
        return db.execute('INSERT INTO jobs(kind,target_type,target_id,payload_json,status,script_id,created_at) VALUES (?,?,?,?,?,?,?)',(kind,'shot',target,json.dumps(payload or {}),status,sid,D.now_ms())).lastrowid
BASE={'format_version':1,'title':'Synthetic audit','characters':[{'name':'A','variants':['day']}],'scenes':[{'name':'room','variants':['day']}],'episodes':[{'ep_num':1,'scenes':[{'scene_num':'1-1','location':'room','shots':[{'duration':5,'characters':[{'name':'A','variant':'day'}],'scene_variant':'day','lines':[{'type':'action','content':'Synthetic action'}]}]}]}]}
# No startup context: no background dispatcher; invoke lifecycle units explicitly below.
c=TestClient(M.app)
sid=upload(c,BASE)
# API secrets use synthetic tokens only.
tokens={'LLM_API_KEY':'synthetic-llm-key-12345','WANQING_API_KEY':'synthetic-wanqing-key-12345','IMAGE_API_KEY':'short-key'}
assert c.put(f'/api/scripts/{sid}/api-env',json={'env':tokens}).status_code==200
r=c.get(f'/api/scripts/{sid}/api-env')
report('api_env_mask',status=r.status_code,returned=r.json()['data']['env'])
r=c.put(f'/api/scripts/{sid}',json={'title':'Synthetic updated'})
report('metadata_update_secret_leak',status=r.status_code,api_env=r.json()['data'].get('api_env'),raw_env_present='api_env_json' in r.json()['data'])
folder=PM.project_folder_for(sid)
r=c.get('/files/scripts/'+folder.name+'/project.db',headers={'Origin':'https://untrusted.example'})
copy=Path(os.environ['DATA_ROOT_OVERRIDE'])/'downloaded.db';copy.write_bytes(r.content)
with sqlite3.connect(copy) as db: leaked=db.execute('SELECT api_env_json FROM scripts').fetchone()[0]
report('static_database_exposure',status=r.status_code,sqlite_header=r.content[:16].decode(errors='replace'),cors=r.headers.get('access-control-allow-origin'),synthetic_keys_recovered=json.loads(leaked))
# Explicit project query loses to unique subentity match in another project.
sid2=upload(c,BASE)
with D.db(sid) as db:
    scene=db.execute('SELECT id FROM scenes LIMIT 1').fetchone()[0]
    foreign_shot=db.execute('INSERT INTO shots(scene_id,shot_idx,notes,mode) VALUES (?,?,?,?)',(scene,99,'original A','omni')).lastrowid
r=c.put(f'/api/shots/{foreign_shot}?script_id={sid2}',json={'notes':'written from B context'})
report('project_query_overridden',status=r.status_code,intended_project=sid2,actual_project=sid,actual_notes=query(sid,'SELECT notes FROM shots WHERE id=?',(foreign_shot,))[0]['notes'])
# Missing selected asset validation.
r=c.post(f'/api/shots/1/select-video/987654?script_id={sid}')
report('dangling_selected_video',status=r.status_code,stored=query(sid,'SELECT selected_video_id FROM shots WHERE id=1')[0])
# Cancellation race: simulate a provider success arriving after cancel.
jid=insertjob(sid,status='running',payload={'owner_type':'shot','owner_id':1,'role':'shot_base'})
r=c.post(f'/api/jobs/{jid}/cancel?script_id={sid}')
before=query(sid,'SELECT status FROM jobs WHERE id=?',(jid,))[0]
set_project_env_context(sid)
img=_save_image_job_done(jid,{'owner_type':'shot','owner_id':1,'role':'shot_base'},'shots/synthetic.png','audit')
clear_project_env_context()
report('cancel_overwritten_by_completion',cancel_http=r.status_code,before=before,after=query(sid,'SELECT status,error FROM jobs WHERE id=?',(jid,))[0],inserted_image=img)
# Two dispatch ticks race after both have selected the same queued record.
qsid=upload(c,BASE); qid=insertjob(qsid)
barrier=threading.Barrier(2); spawned=[]
Q.register_runner('image_pending',lambda _:None,'image')
def cap(s,pool):
    if pool=='video': barrier.wait(timeout=5)
    return 1
with patch.object(Q,'_project_cap',side_effect=cap),patch.object(Q,'_spawn_worker',side_effect=lambda fn,j,s:spawned.append([j,s])):
    ts=[threading.Thread(target=Q._tick_project,args=(qsid,)) for _ in range(2)]
    for t in ts:t.start()
    for t in ts:t.join()
report('duplicate_dispatch_same_job',job=qid,spawned=spawned)
# Recovery does not enforce configured cap. Isolate index to synthetic queue project.
for _ in range(2):insertjob(qsid,status='running')
spawned=[]
with patch.object(PM,'_INDEX',{qsid:PM.project_folder_for(qsid)}),patch.object(Q,'_project_cap',return_value=1),patch.object(Q,'_spawn_worker',side_effect=lambda fn,j,s:spawned.append([j,s])):
    Q.resume_orphan_jobs()
report('orphan_recovery_cap_bypass',configured_cap=1,spawn_count=len(spawned))
# Demonstrate last-write-wins stale line arrays with two writers.
u=f'/api/shots/1?script_id={sid}'
a=c.get(u).json()['data']['lines']; b=json.loads(json.dumps(a))
a[0]['content']='creator A edit'; c.put(u,json={'lines':a})
b.append({'type':'action','content':'creator B addition'}); r=c.put(u,json={'lines':b})
report('two_creator_lost_update',status=r.status_code,final_lines=c.get(u).json()['data']['lines'])
# Shared real bridge fixture, not donor user's assets.
bridge=Path('/Users/xiaobaimac/Developer/story-production-workbench/docs/evidence/bridge')
for name in ('synthetic-export.json','synthetic-export.md'):
    raw=(bridge/name).read_bytes(); x=upload(c,raw,name); y=upload(c,raw,name)
    report('bridge_ingest_'+name,first_id=x,repeat_id=y,episodes=query(x,'SELECT COUNT(*) AS n FROM episodes')[0]['n'],shots=query(x,'SELECT COUNT(*) AS n FROM shots')[0]['n'],required_refs=query(x,'SELECT required_refs_json FROM shots'),refs_status=c.get(f'/api/scripts/{x}/refs-status').json()['data'])
# Duplicate episode IDs/negative duration accepted by parser -> inspect actual persisted values.
dup=json.loads(json.dumps(BASE)); dup['episodes'][0]['scenes'][0]['shots'][0]['duration']=-9
dup['episodes'].append(json.loads(json.dumps(dup['episodes'][0])))
dup['episodes'][1]['scenes'][0]['shots'][0]['characters']=[{'name':'B','variant':'night'}]
before_projects=len(PM._INDEX)
cdup=TestClient(M.app,raise_server_exceptions=False)
rdup=cdup.post('/api/scripts/upload',files={'file':('duplicate.json',json.dumps(dup).encode(),'application/json')})
report('duplicate_episode_ingest',status=rdup.status_code,body=rdup.text,projects_before=before_projects,projects_after=len(PM._INDEX))
negative=json.loads(json.dumps(BASE)); negative['episodes'][0]['scenes'][0]['shots'][0]['duration']=-9
dsid=upload(c,negative)
report('negative_duration_ingest',shots=query(dsid,'SELECT duration FROM shots'))
# 60 episodes, 3 scenes * 10 shots = 1800 synthetic shots; smoke timing, not load benchmark.
big=json.loads(json.dumps(BASE)); big['title']='60 episode synthetic'
big['episodes']=[{'ep_num':ep,'scenes':[{'scene_num':f'{ep}-{sc}','location':'room','shots':[json.loads(json.dumps(BASE['episodes'][0]['scenes'][0]['shots'][0])) for _ in range(10)]} for sc in range(1,4)]} for ep in range(1,61)]
t0=time.perf_counter(); bs=upload(c,big); dt=time.perf_counter()-t0
t0=time.perf_counter(); rr=c.get(f'/api/scripts/{bs}/refs-status'); dt2=time.perf_counter()-t0
report('scale_60_episodes_1800_shots_smoke',ingest_seconds=round(dt,3),refs_status_seconds=round(dt2,3),refs_status_http=rr.status_code,shots=query(bs,'SELECT COUNT(*) n FROM shots')[0]['n'])
# Project config atomic grouping is bypassed by clients' second environment fallback.
from backend.clients import llm, seedance
from backend.project_env import get_project_env_var
with patch.dict(os.environ, {'LLM_BASE_URL':'https://global.invalid/v1','LLM_MODEL':'global-model'}):
    set_project_env_context(sid)
    direct=get_project_env_var('LLM_BASE_URL')
    cfg=llm._get_config()
    report('atomic_config_fallback_bypass',project_key=cfg[1],project_getter_base=direct,client_base=cfg[2],client_model=cfg[3])
    clear_project_env_context()
set_project_env_context(sid)
with patch.dict(os.environ, {'MOCK_MODE':'true'}), patch.object(llm,'_chat_openai_compat',return_value='fake-transport-response') as real_branch:
    response=llm.chat('synthetic prompt')
    report('llm_mock_mode_does_not_gate_calls',mock_mode=os.environ['MOCK_MODE'],real_transport_branch_called=real_branch.called,response=response)
clear_project_env_context()
with D.db(sid) as db:
    fks={table:[list(x) for x in db.execute('PRAGMA foreign_key_list('+table+')')] for table in ('episodes','scenes','shots','videos','images','script_lines')}
report('actual_v2_foreign_keys',tables=fks)
# No-key video request in real mode yields PNG bytes with .mp4 extension.
from PIL import Image
buf=io.BytesIO(); Image.new('RGB',(2,2),(1,2,3)).save(buf,format='PNG')
r=c.post(f'/api/shots/1/upload-image?script_id={sid}',files={'file':('synthetic.png',buf.getvalue(),'image/png')})
iid=r.json()['data']['image_id']
with patch.dict(os.environ,{'MOCK_MODE':'false'}):
    r=c.post(f'/api/shots/1/generate-video-v2?script_id={sid}',json={'provider':'seedance','mode':'omni','refs':[{'kind':'image','image_id':iid}]})
video=r.json()['data']['video']; vid=video['id']
vp=query(sid,'SELECT file_path FROM videos WHERE id=?',(vid,))[0]['file_path']
report('real_mode_unconfigured_video_mock',status=r.status_code,provider=video['provider'],file_suffix=Path(vp).suffix,bytes_are_png=(folder/vp).read_bytes().startswith(b'\x89PNG'))
c.post(f'/api/videos/{vid}/toggle-star?script_id={sid}')
exportdir=tempfile.mkdtemp(prefix='visual_export_',dir='/private/tmp')
r=c.post(f'/api/scripts/{sid}/export',json={'target_dir':exportdir})
import zipfile
rz=c.get(f'/api/scripts/{sid}/export-zip')
with zipfile.ZipFile(io.BytesIO(rz.content)) as z: names=z.namelist(); png_copied=any(z.read(n).startswith(b'\x89PNG') for n in names if n.endswith('.mp4'))
report('export_synthetic_mock_asset',copy_http=r.status_code,copy_result=r.json()['data'],zip_http=rz.status_code,zip_entries=names,png_with_mp4_extension_in_zip=png_copied)
Path('/Users/xiaobaimac/Developer/story-production-workbench/docs/evidence/visual/probe-results.json').write_text(json.dumps(RESULTS,ensure_ascii=False,indent=2))
print('PROBE_EXIT=0')
