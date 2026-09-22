# Synthetic pseudo-terminal integration, not a real creator acceptance session.
import json, os, pty, re, select, subprocess, sys, time
request=json.load(sys.stdin)
master, slave=pty.openpty()
process=subprocess.Popen(request['argv'],stdin=slave,stdout=slave,stderr=slave,close_fds=True)
os.close(slave)
output=b''
answered=False
deadline=time.monotonic()+10
try:
    while time.monotonic()<deadline:
        if select.select([master],[],[],0.1)[0]:
            try: chunk=os.read(master,65536)
            except OSError: break
            if not chunk: break
            output+=chunk
            match=re.search(rb'\xe8\xbe\x93\xe5\x85\xa5 ([0-9a-f]{12}) ',output)
            if match and not answered:
                os.write(master,(match.group(1) if request['accept'] else b'cancel')+b'\n')
                answered=True
        if process.poll() is not None: break
    if process.poll() is None:
        process.wait(timeout=2)
finally:
    if process.poll() is None: process.kill();process.wait()
    os.close(master)
text=output.decode('utf-8',errors='replace')
results=[]
for line in text.splitlines():
    # readline may emit terminal control bytes before the final JSON line.
    start=line.find('{"ok":')
    if start>=0:
        try: results.append(json.loads(line[start:]))
        except ValueError: pass
print(json.dumps({'exitCode':process.returncode,'prompted':answered,'viewSeen':'"content"' in text and '"member"' in text,'result':results[-1] if results else None}))
