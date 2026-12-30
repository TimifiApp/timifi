"""Use a fresh temporary deployment directory for every archive."""
import io
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path


class ArchiveTest(unittest.TestCase):
    def run_unpack(self, name, link=False):
        stream = io.BytesIO()
        with tarfile.open(fileobj=stream, mode="w") as tar:
            for src in ["api.ts", "worker.ts", "package.json", "package-lock.json", name]:
                member = tarfile.TarInfo(src)
                if link and src == name:
                    member.type = tarfile.SYMTYPE
                    member.linkname = "api.ts"
                else:
                    member.size = 2
                tar.addfile(member, io.BytesIO(b"{}"))
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "release"
            dest.mkdir()
            res = subprocess.run(
                [sys.executable, "-I", Path(__file__).with_name("unpack.py"), dest],
                input=stream.getvalue(), capture_output=True, timeout=10,
            )
            self.assertFalse((Path(tmp) / "escape").exists())
            if res.returncode == 0:
                self.assertEqual((dest / name).read_bytes(), b"{}")
            return res.returncode

    def test_bundles(self):
        for path in ("web/assets/node_modules/font/a.ttf", "web/index.html", ".env.example"):
            with self.subTest(path=path):
                self.assertEqual(self.run_unpack(path), 0)

    def test_reject(self):
        for path in ("../escape", "web/../../escape", "web/.env", "node_modules/a", "settings.json", "api.ts"):
            with self.subTest(path=path):
                self.assertNotEqual(self.run_unpack(path), 0)
        self.assertNotEqual(self.run_unpack("web/link", link=True), 0)


if __name__ == "__main__":
    unittest.main()
