"""Read-only source integrity and local documentation-link verification."""
import hashlib
import json
import pathlib
import re
import stat
import sys
import urllib.parse

repo = pathlib.Path(__file__).resolve().parents[2]
source = repo.parent / 'workbench-source-lab'
baseline = json.loads((repo / 'docs/evidence/baseline/source-manifest.json').read_text())
expected = {r['path']: r for r in baseline}
actual = {str(p.relative_to(source)): p for p in source.rglob('*') if p.is_file()}
errors = []
for name in ('README.md', 'AGENTS.md', '.gitignore', 'docs/PROJECT.md', 'docs/CURRENT.md', 'docs/DECISIONS.md'):
    if not (repo / name).is_file():
        errors.append({'missing_governance_file': name})
for rel in sorted(expected.keys() | actual.keys()):
    if rel not in expected or rel not in actual:
        errors.append({'source_inventory_mismatch': rel})
        continue
    p = actual[rel]; s = p.stat(); b = p.read_bytes()
    values = {'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(),
              'mode': stat.S_IMODE(s.st_mode), 'mtime_ns': s.st_mtime_ns}
    for field, value in values.items():
        if value != expected[rel][field]:
            errors.append({'source_changed': rel, 'field': field})
links = 0
for p in [*sorted(repo.glob('*.md')), *sorted((repo / 'docs').rglob('*.md'))]:
    # Only real Markdown inline links. Source-code path annotations aren't links.
    text = re.sub(r'```.*?```', '', p.read_text(), flags=re.S)
    for raw in re.findall(r'\[[^\]]*\]\(([^)]+)\)', text):
        url = raw.strip('<>')
        if re.match(r'^[a-zA-Z]+://', url):
            continue
        location = urllib.parse.unquote(url.split('#', 1)[0])
        if not location:
            continue
        target = pathlib.Path(location) if location.startswith('/') else p.parent / location
        links += 1
        if not target.exists():
            errors.append({'broken_link': str(p.relative_to(repo)), 'target': url})
result = {'source_files': len(expected), 'source_inventory_and_bytes_mode_mtime_unchanged': not any('source' in str(e) for e in errors),
          'local_markdown_links_checked': links, 'errors': errors,
          'limitations': 'Checks file targets, not Markdown fragment anchors, web availability, or architectural semantics.'}
print(json.dumps(result, ensure_ascii=False, indent=2))
sys.exit(1 if errors else 0)
