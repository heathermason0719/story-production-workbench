"""Loaded only in audit subprocesses: block network, child processes, donor writes."""
import os, sys
from pathlib import Path

def guard(event, args):
    if event in ('socket.connect', 'socket.connect_ex', 'socket.getaddrinfo', 'socket.sendto', 'subprocess.Popen', 'os.system', 'os.posix_spawn', 'os.spawn'):
        raise PermissionError('AUDIT_BLOCKED: ' + event)
    if event == 'open':
        path, mode, flags = args
        if isinstance(path, (str, bytes, os.PathLike)):
            p = str(Path(os.fsdecode(path)).resolve())
            writing = bool(flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND))
            if writing and p.startswith('/Users/xiaobaimac/Developer/workbench-source-lab/'):
                raise PermissionError('AUDIT_BLOCKED donor write')
sys.addaudithook(guard)
