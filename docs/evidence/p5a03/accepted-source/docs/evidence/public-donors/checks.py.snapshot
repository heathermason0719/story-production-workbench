"""Audit-only harness; upstream source remains outside this repository.

Usage: python3 -B docs/evidence/public-donors/checks.py EXTERNAL_SOURCE_ROOT
See evidence/README.md E11 for scope and exact pinned inputs.
"""
import os,sys,pathlib,tempfile,unittest,json,ast,logging,types,hashlib
ROOT=pathlib.Path(sys.argv[1]).resolve()
manifest=json.loads((pathlib.Path(__file__).parent/'sources.json').read_text())
for repository in manifest['repositories']:
 if repository['requested_repository'] not in ('alibaba/lumenx','zenstory-ai/drama-skills'):continue
 for source in repository['inspected_file_identity']+repository.get('execution_input_identity',[]):
  path=ROOT/repository['temporary_directory_name']/'source'/source['path']
  if hashlib.sha256(path.read_bytes()).hexdigest()!=source['sha256']:
   raise SystemExit('source identity mismatch: '+str(path))
work=pathlib.Path(tempfile.mkdtemp(prefix='donor-check-',dir='/private/tmp'))
os.environ.clear();os.environ.update({'HOME':str(work),'TMPDIR':str(work),'PATH':'/usr/bin:/bin','PYTHONDONTWRITEBYTECODE':'1'})
os.chdir(work)
def audit(event,args):
 if event.startswith(('socket.','subprocess.','os.system','os.posix_spawn','pty.spawn')):raise RuntimeError('blocked external operation '+event)
 if event=='open':
  path,mode,flags=args
  writing=bool(flags & (os.O_WRONLY|os.O_RDWR|os.O_CREAT|os.O_TRUNC|os.O_APPEND))
  if writing and not isinstance(path,int) and not pathlib.Path(path).resolve().is_relative_to(work):raise RuntimeError('blocked write')
sys.addaudithook(audit)
suite=ROOT/'zenstory-ai__drama-skills'/'source';sys.path.insert(0,str(suite))
tests=unittest.defaultTestLoader.loadTestsFromNames(['tests.test_structural_validators','tests.test_voice_direction'])
result=unittest.TextTestRunner(verbosity=1).run(tests)
checks=[]
src=ROOT/'alibaba__lumenx/source/src/apps/comic_gen/pipeline.py'
a=ast.parse(src.read_text());cls=next(n for n in a.body if isinstance(n,ast.ClassDef) and n.name=='ComicGenPipeline')
selected=[n for n in cls.body if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)) and n.name in ['_recover_orphan_tasks','auto_select_latest_video']]
for n in selected:n.returns=None
module=ast.fix_missing_locations(ast.Module(body=selected,type_ignores=[]))
ns={'logger':logging.getLogger('probe'),'GenerationStatus':types.SimpleNamespace(COMPLETED='completed')}
exec(compile(module,str(src),'exec'),ns)
N=types.SimpleNamespace
pending=N(status='processing',error=None,provider_task_id='accepted-remote-1');done=N(status='completed',error=None)
fake=N(scripts={'p':N(video_tasks=[pending,done])},_save_data=lambda:None,_ORPHAN_RECOVERY_REASON='restarted')
ns['_recover_orphan_tasks'](fake);assert pending.status=='failed' and done.status=='completed'
checks.append({'id':'L1','observation':'orphan sweep marks accepted processing task failed; preserves completed; no provider query','passed':True})
frame=N(id='s',is_video_pinned=False,selected_video_id='old',video_url='old.mp4',final_take_id='old')
old=N(id='old',frame_id='s',status='completed',video_url='old.mp4',created_at=1)
new=N(id='new',frame_id='s',status='completed',video_url='new.mp4',created_at=2)
fake=N(scripts={'p':N(frames=[frame],video_tasks=[old,new])},_save_data=lambda:None)
ns['auto_select_latest_video'](fake,'p','s');assert frame.selected_video_id=='new' and frame.final_take_id=='old'
checks.append({'id':'L2','observation':'unpinned active selection changes to newest task; final_take_id remains independent','passed':True})
frame.is_video_pinned=True;frame.selected_video_id='old';frame.video_url='old.mp4'
ns['auto_select_latest_video'](fake,'p','s');assert frame.selected_video_id=='old'
checks.append({'id':'L3','observation':'manual pin protects active selection from automatic replacement','passed':True})
print(json.dumps({'python':sys.version.split()[0],'external_network_and_subprocess':'denied by audit hook','writes':'fresh temp directory only','upstream_suite':{'tests':result.testsRun,'failures':len(result.failures),'errors':len(result.errors),'skipped':len(result.skipped)},'ast_method_probes':checks,'boundary':'selected stdlib tests and isolated original methods, not full application or provider validation'},ensure_ascii=False))
sys.exit(0 if result.wasSuccessful() else 1)
