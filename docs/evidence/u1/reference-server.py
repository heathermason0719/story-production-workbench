"""Copy-only W visual reference; no original backend or user data is started."""
from pathlib import Path
import importlib.util
import shutil
import sys

repo = Path(__file__).resolve().parents[3]
allowed = repo / 'tmp/u1'
target = Path(sys.argv[1]).resolve()
if target == allowed or allowed not in target.parents:
    raise SystemExit('a fresh tmp/u1 subdirectory is required')
target.mkdir()
source = repo.parent / 'workbench-source-lab/reference-ux-playground'
for name in ('server.py', 'mock-bridge.js'):
    shutil.copyfile(source / name, target / name)
shutil.copytree(source / 'apps/screenwriter', target / 'apps/screenwriter')
spec = importlib.util.spec_from_file_location('u1_reference', target / 'server.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
server = module.DemoServer(('127.0.0.1', 0), module.Handler)
server.app = 'screenwriter'
print('http://127.0.0.1:' + str(server.server_address[1]), flush=True)
try:
    server.serve_forever()
finally:
    server.server_close()
