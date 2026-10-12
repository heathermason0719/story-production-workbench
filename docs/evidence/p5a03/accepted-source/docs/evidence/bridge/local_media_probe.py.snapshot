"""Audit local tail-frame helper with synthetic video; never invoke Dreamina or network."""
import ast
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from typing import Optional

source = Path(sys.argv[1]) / 'backend/clients/dreamina_cli.py'
root = Path(tempfile.mkdtemp(prefix='story-media-audit-', dir='/private/tmp'))
ffmpeg = '/usr/local/bin/ffmpeg'
env = {'PATH': '/usr/local/bin:/usr/bin:/bin', 'HOME': str(root)}
def run(args):
    p = subprocess.run(args, capture_output=True, env=env, timeout=30)
    if p.returncode:
        raise RuntimeError(p.stderr.decode(errors='replace'))
    return p.stdout
version = run([ffmpeg, '-version']).decode().splitlines()[0]
video = root / 'red_then_blue.mp4'
run([ffmpeg, '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=32x32:r=25:d=1.5',
     '-f', 'lavfi', '-i', 'color=c=blue:s=32x32:r=25:d=0.5',
     '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[out]', '-map', '[out]',
     '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(video)])
# Compile just the two original pure/local functions. No module startup, CLI, or credentials.
tree = ast.parse(source.read_text())
selected = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ('_ffmpeg_exe','extract_last_frame_url')]
assert len(selected) == 2
class LocalProcess:
    @staticmethod
    def run(args, **kwargs):
        assert args[0] == ffmpeg and str(video) in args, args
        kwargs['env'] = env
        return subprocess.run(args, **kwargs)
context = {'os': os, 'Path': Path, 'shutil': shutil, 'subprocess': LocalProcess, 'Optional': Optional}
exec(compile(ast.Module(body=selected, type_ignores=[]), str(source), 'exec'), context)
tail = context['extract_last_frame_url']({'result_json': {'videos': [{'path':str(video)}]}})
assert tail and Path(tail).exists()
def pixel(path):
    return list(run([ffmpeg, '-v', 'error', '-i', str(path), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])[:3])
actual = pixel(tail)
last = root / 'last.png'
run([ffmpeg, '-v', 'error', '-sseof', '-0.04', '-i', str(video), '-frames:v', '1', str(last)])
expected = pixel(last)
assert actual[0] > 200 and actual[2] < 20, actual
assert expected[2] > 200 and expected[0] < 20, expected
print(json.dumps({'id':'B10-local-tail-frame-is-one-second-early', 'ffmpeg':version,
                  'source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),
                  'synthetic_video':str(video),'helper_pixel_rgb':actual,'actual_last_pixel_rgb':expected,
                  'source_lines':'dreamina_cli.py:248-254 uses -sseof -1 with one frame',
                  'external_calls':0,'limitation':'Extracted original functions, not full provider/worker integration.'}, indent=2))
