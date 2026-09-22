"""Audit only: execute the pure parser from its original bytes, without imports writing pycache."""
import dataclasses
import json
import pathlib
import sys
import types

root = pathlib.Path(sys.argv[1])
module = types.ModuleType('audited_parser')
sys.modules[module.__name__] = module
exec(compile((root / 'backend/parser.py').read_text(), str(root / 'backend/parser.py'), 'exec'), module.__dict__)
here = pathlib.Path(__file__).parent
checks = []
for name in ('synthetic-export.json', 'synthetic-export.md'):
    parsed = module.parse_script_with_meta((here / name).read_text())
    assert len(parsed.episodes) == 2
    assert sum(len(s.beats) for e in parsed.episodes for s in e.scenes) == 2
    assert len(parsed.beat_required_refs) == 2
    checks.append({'file': name, 'episodes': 2, 'beats': 2, 'required_refs': [dataclasses.asdict(v) for v in parsed.beat_required_refs.values()]})
payload = json.loads((here / 'synthetic-export.json').read_text())
payload['episodes'].append(payload['episodes'][0])
parsed = module.parse_script_with_meta(json.dumps(payload))
assert len(parsed.episodes) == 3 and len(parsed.beat_required_refs) == 2
checks.append({'id': 'B07-duplicate-episode-identity-not-rejected', 'episodes': 3, 'reference_keys': 2})
payload = json.loads((here / 'synthetic-export.json').read_text())
payload['episodes'][0]['scenes'][0]['shots'][0]['duration'] = -10
parsed = module.parse_script_with_meta(json.dumps(payload))
assert parsed.episodes[0].scenes[0].beats[0].duration == -10
checks.append({'id': 'B08-negative-duration-accepted-by-parser', 'duration': -10})
print(json.dumps({'python': sys.version, 'checks': checks, 'external_calls': 0}, ensure_ascii=False, indent=2))
