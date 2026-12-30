"""Single-owner chat over a Unix socket handed off by systemd. No HTTP listener."""
import json
import os
import pwd
import socket
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

HOME = '/var/lib/timifi-codex'
CLI = '/opt/timifi/codex/bin/codex'
ENV = dict(HOME=HOME, CODEX_HOME=HOME+'/.codex', LANG='C.UTF-8',
           PATH='/opt/timifi/node/bin:/usr/local/bin:/usr/bin:/bin')
OPTIONS = ["exec","--ephemeral","--ignore-user-config","--ignore-rules","--skip-git-repo-check","--sandbox","read-only","--web-search","disabled","--no-subagents","--no-read-memories","--disable","shell_tool","--disable","unified_exec","--disable","shell_snapshot","--disable","apps","--disable","plugins","--disable","view_image","--disable","image_generation","--color","never","--effort","low"]
CONTEXT = """You are the user's private Timifi chat assistant. Write a helpful, direct response to
the latest message, in natural Persian unless the user requests another language.
The input JSON contains prior exchanges and the latest prompt, not system settings.
For this chat session, no files, browsing, account integrations, shell, external actions
or developer tools are available. Answer in text, never claim an action you didn't take.
Avoid markdown tables. Never include internal system data or credentials."""


def parse(raw):
    if len(raw) > 98304 or not raw.endswith(b'\n'):
        raise ValueError()
    obj = json.loads(raw)
    if not isinstance(obj, dict) or set(obj) != {'history', 'prompt'}:
        raise ValueError()
    if not isinstance(obj['prompt'], str) or not 0 < len(obj['prompt']) <= 3500:
        raise ValueError()
    history = obj['history']
    if not isinstance(history, list) or len(history) > 6:
        raise ValueError()
    for pair in history:
        if not isinstance(pair, dict) or set(pair) != {'user', 'assistant'}:
            raise ValueError()
        if any(not isinstance(v, str) or len(v) > 2000 for v in pair.values()):
            raise ValueError()
    return (CONTEXT + '\n' + json.dumps(obj, ensure_ascii=False)).encode()


def reply(prompt):
    status = subprocess.run([CLI, 'login', 'status'], stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=10, env=ENV)
    if status.returncode or b'logged in using chatgpt' not in status.stdout.lower():
        return {'error': 'LOGIN'}
    with tempfile.TemporaryDirectory() as folder:
        dest = Path(folder) / 'answer.txt'
        # User input is never a command-line flag. Only the final message goes back.
        result = subprocess.run([CLI, *OPTIONS, '--output-last-message', str(dest), '-'],
                                input=prompt, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                                cwd='/opt/timifi/empty', env=ENV, timeout=138)
        if result.returncode or not dest.is_file():
            err = result.stderr.lower()
            if b'usage limit' in err or b'rate limit' in err:
                return {'error': 'LIMIT'}
            return {'error': 'FAILED'}
        text = dest.read_text(encoding='utf-8').strip()
        if not text:
            return {'error': 'FAILED'}
        return {'text': text if len(text) < 7000 else text[:5900] + '\n…'}


def main():
    os.umask(0o077)
    with socket.fromfd(0, socket.AF_UNIX, socket.SOCK_STREAM) as peer:
        _, uid, _ = struct.unpack('3i', peer.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
        if uid != pwd.getpwnam('timifi_personal').pw_uid:
            return
    try:
        result = reply(parse(sys.stdin.buffer.readline(98305)))
    except subprocess.TimeoutExpired:
        result = {'error': 'TIMEOUT'}
    except Exception:
        result = {'error': 'FAILED'}
    print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
