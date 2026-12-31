"""Provision the personal service encryption key once and refresh the host address exclusion list."""
import grp
import ipaddress
import json
import os
from pathlib import Path
import secrets
import stat
import subprocess
import tempfile


def provision():
    if os.geteuid() != 0:
        raise SystemExit('Run as root on the Timifi personal server.')
    os.umask(0o077)
    folder = Path('/etc/timifi/personal')
    gid = grp.getgrnam('timifi_personal').gr_gid
    key = folder / 'mcp.key'
    if not key.exists():
        with key.open('xb') as handle:
            handle.write(secrets.token_bytes(32))
            os.fchown(handle.fileno(), 0, gid)
            os.fchmod(handle.fileno(), 0o640)
    info = key.lstat()
    if (not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o640 or
            info.st_uid or info.st_gid != gid or info.st_size != 32):
        raise SystemExit('Check the existing key and permissions. The key was not replaced.')
    interfaces = json.loads(subprocess.check_output(['ip', '-j', 'address']))
    addresses = {str(ipaddress.ip_address(a['local'])) for item in interfaces
                 for a in item.get('addr_info', []) if 'local' in a}
    if not addresses:
        raise SystemExit('No host addresses found.')
    with tempfile.NamedTemporaryFile(mode='w', dir=folder, delete=False) as handle:
        handle.write('\n'.join(sorted(addresses)) + '\n')
        os.fchown(handle.fileno(), 0, gid)
        os.fchmod(handle.fileno(), 0o640)
    os.replace(handle.name, folder / 'mcp-local-ips')


if __name__ == '__main__':
    provision()
