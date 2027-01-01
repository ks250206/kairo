"""Unpack a native distribution and exercise its user-facing launcher."""
import csv
from pathlib import Path
import hashlib
import io
import json
import math
import shutil
import subprocess
import sys
import tempfile

archive, = Path("target").glob("kairo-*.zip" if sys.platform == "win32" else "kairo-*.tar.gz")
assert hashlib.sha256(archive.read_bytes()).hexdigest() == Path(str(archive)+".sha256").read_text().split()[0]
with tempfile.TemporaryDirectory(prefix="kairo test ") as tmp:
    shutil.unpack_archive(archive, tmp)
    root, = Path(tmp).iterdir()
    exe = root / ("kairo.exe" if sys.platform == "win32" else "kairo")

    def run(*args, data=None):
        return subprocess.check_output([exe, *args], input=data, text=True, cwd=root, timeout=90)

    divider = run("circuits/divider.cir")
    assert math.isclose(float(divider.splitlines()[1].split(",")[1]), 10/3)
    assert run("-", data=(root / "circuits/divider.cir").read_text()) == divider
    assert len(json.loads(run("--format", "json", "circuits/advanced/transport.cir"))["rows"]) == 34
    assert len(list(csv.DictReader(io.StringIO(run("circuits/advanced/line.cir"))))) == 201
    assert "V(out)" in run("circuits/advanced/feedback.cir")
    trace = list(csv.DictReader(io.StringIO(run("circuits/advanced/choke.cir"))))
    assert math.isclose(float(trace[-1]["I(l1)"]), 4.59321205, rel_tol=1e-6)
    recovery = list(csv.DictReader(io.StringIO(run("circuits/advanced/recovery.cir"))))
    assert float(recovery[24]["I(d1)"]) < -0.015
    print("Verified", archive, "on", sys.platform)
