"""Accept a Git archive and optional static Expo web bundle, never links."""
import io
import sys
import tarfile
from pathlib import Path

root = Path(sys.argv[1]).resolve(strict=True)
total = 0
limit = 32 * 1024 * 1024
payload = sys.stdin.buffer.read(limit + 1)
if len(payload) > limit:
    raise ValueError("Archive too large")
with tarfile.open(fileobj=io.BytesIO(payload), mode="r:") as tar:
    for n, item in enumerate(tar):
        parts = Path(item.name).parts
        asset = parts[:2] == ('web', 'assets')
        if n > 3000 or not parts or '..' in parts or item.name.startswith('/') or any(
            (p.startswith('.') and parts != ('.env.example',)) or p in {'data', 'settings.json'}
            or (p == 'node_modules' and not asset)
            for p in parts
        ):
            raise ValueError("Unexpected file in release")
        total += item.size
        if total > limit or not (item.isdir() or item.isreg()):
            raise ValueError("Only source files are allowed")
        dest = root / item.name
        if not dest.resolve().is_relative_to(root):
            raise ValueError('Outside release')
        if item.isdir():
            dest.mkdir(exist_ok=True, parents=True)
        else:
            dest.parent.mkdir(exist_ok=True, parents=True)
            with dest.open('xb') as output:
                output.write(tar.extractfile(item).read())
for name in ['api.ts', 'worker.ts', 'package-lock.json', 'package.json']:
    if not (root/name).is_file():
        raise ValueError("Incomplete release")
