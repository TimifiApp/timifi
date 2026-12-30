"""Read only ordinary files from a bounded, server-only Git archive."""
import sys
import tarfile
from pathlib import Path

root = Path(sys.argv[1]).resolve(strict=True)
total = 0
with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as tar:
    for item in tar:
        parts = Path(item.name).parts
        if not parts or '..' in parts or item.name.startswith('/') or any(
            p.startswith('.') and p != '.env.example' or p in {'node_modules', 'data', 'settings.json'}
            for p in parts
        ):
            raise ValueError("Unexpected file in release")
        total += item.size
        if total > 16000000 or not (item.isdir() or item.isreg()):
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
