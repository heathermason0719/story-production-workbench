import json, os, pty, re, select, signal, subprocess, sys, time
node, root, policy = sys.argv[1:]
count = len(json.load(open(policy)).get('actorIds', [None]))
master, slave = pty.openpty()
child = subprocess.Popen([node, 'src/workspace-cli.mjs', root, policy], stdin=slave, stdout=slave, stderr=slave)
os.close(slave)
buffer = ''
def stop_signal(_signal, _frame):
    raise SystemExit(1)
signal.signal(signal.SIGTERM, stop_signal)
def links(expected):
    global buffer
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        matches = re.findall(r'http://127\.0\.0\.1:[0-9]+/[^\s]*#[a-f0-9]{64}', buffer)
        if len(matches) >= expected:
            return matches
        if child.poll() is not None:
            raise RuntimeError('Synthetic workspace launcher exited')
        if select.select([master], [], [], .05)[0]:
            buffer += os.read(master, 65536).decode('utf-8')
    raise RuntimeError('Synthetic terminal link timeout')
try:
    initial = links(count)
    print(json.dumps({'urls': initial[:count]}), flush=True)  # Private parent pipe only.
    expected = count
    commands = ''
    stopping = False
    while not stopping:
        # Drain the PTY even while the parent uses HTTP. macOS TTY output can
        # otherwise block Node's synchronous console writes before its loop runs.
        readable = select.select([master, sys.stdin.fileno()], [], [], .05)[0]
        if master in readable:
            buffer += os.read(master, 65536).decode('utf-8')
        if sys.stdin.fileno() not in readable:
            continue
        data = os.read(sys.stdin.fileno(), 65536)
        if not data:
            break
        commands += data.decode('utf-8')
        while '\n' in commands:
            line, commands = commands.split('\n', 1)
            message = json.loads(line)
            if message['command'] == 'stop':
                stopping = True
                break
            member = message['member']
            if not isinstance(member, int) or not 1 <= member <= count:
                raise RuntimeError('Invalid synthetic member')
            os.write(master, ('r ' + str(member) + '\n').encode())
            expected += 1
            print(json.dumps({'url': links(expected)[-1]}), flush=True)

finally:
    child.terminate()
    try:
        child.wait(timeout=10)
    except subprocess.TimeoutExpired:
        child.kill()
        child.wait()
    os.close(master)
