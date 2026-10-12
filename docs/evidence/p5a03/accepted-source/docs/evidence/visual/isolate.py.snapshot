"""Prepare an audit-only source copy; never copy runtime data or credentials."""
import hashlib, json, shutil
from pathlib import Path
SRC = Path('/Users/xiaobaimac/Developer/workbench-source-lab/duanju-gen-enterprise')
DST = Path('/private/tmp/visual-audit/source')
DST.mkdir(parents=True, exist_ok=True)
manifest = {}
for folder in ('backend', 'frontend', 'tests', 'docs'):
    for src in (SRC / folder).rglob('*'):
        if not src.is_file() or '__pycache__' in src.parts or src.is_symlink():
            continue
        rel = src.relative_to(SRC)
        if src.suffix not in ('.py', '.js', '.css', '.html', '.json', '.md'):
            continue
        dst = DST / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
        manifest[str(rel)] = hashlib.sha256(src.read_bytes()).hexdigest()
for name in ('README.md', 'requirements.txt', 'run.py'):
    shutil.copyfile(SRC/name, DST/name)
    manifest[name] = hashlib.sha256((SRC/name).read_bytes()).hexdigest()
Path('/private/tmp/visual-audit/source-hashes.json').write_text(json.dumps(manifest, indent=2))
print(f'Copied {len(manifest)} allowlisted files; no .env, data, cache, or git copied.')
