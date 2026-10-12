"""Prepare an external, unchanged-source compilation slice. Never installs or runs it."""
import hashlib,json,pathlib,shutil,sys
source=pathlib.Path(sys.argv[1]).resolve()
target=pathlib.Path(sys.argv[2]).resolve()
evidence=pathlib.Path(__file__).resolve().parent
repo=evidence.parents[2]
if not target.is_relative_to(pathlib.Path('/private/tmp')) or target==source or target.is_relative_to(source) or target.is_relative_to(repo):
    raise SystemExit('target must be a distinct external /private/tmp directory')
if target.exists():raise SystemExit('choose a new target; existing source or experiment is never overwritten')
manifest=json.loads((evidence/'source-map.json').read_text())
for f in manifest['compiled_upstream_files']:
    p=source/f['path']
    if hashlib.sha256(p.read_bytes()).hexdigest()!=f['sha256']:raise SystemExit('source mismatch: '+f['path'])
for f in manifest['compiled_upstream_files']:
    p=source/f['path'];q=target/p.relative_to(source/'backend');q.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,q)
shutil.copyfile(evidence/'canvas_contract_test.go',target/'internal/repository/canvas_contract_test.go')
(target/'go.mod').write_text(manifest['slice_go_mod'])
(target/'go.sum').write_text(manifest['slice_go_sum'])
print(target)
