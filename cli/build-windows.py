"""Build the Windows native solver with the same driver as the POSIX package."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile
import tomllib

root = Path(__file__).resolve().parents[1]
target = root / "target"
target.mkdir(exist_ok=True)
version = tomllib.loads((root / "shiki.toml").read_text())["package"]["version"]
pkg = f"kairo-{version}-windows-x86_64"
with tempfile.TemporaryDirectory(dir=target) as tmp:
    work = Path(tmp)
    out = work / pkg
    (out / "bin").mkdir(parents=True)
    (work / "src").mkdir()
    (work / "shiki.toml").write_text((root / "cli/shiki.toml").read_text().replace('path = ".."', 'path = "../.."'))
    for src in ["driver.shiki", "export.shiki"]:
        shutil.copy(root / "cli/src" / src, work / "src")
    shutil.copy(root / "cli/native.shiki", work / "src/main.shiki")
    subprocess.run(["shiki", "build", work, "--target", "native", "--release",
                    "-o", out / "bin/kairo-core.exe"], check=True)
    for src in ["README.md", "LICENSE", "cli/kairo.ps1"]:
        shutil.copy(root / src, out)
    (out / "kairo.cmd").write_text('@echo off\npowershell.exe -NoProfile -File "%~dp0kairo.ps1" %*\n')
    shutil.copytree(root / "circuits", out / "circuits")
    licenses = out / "licenses/shiki"
    licenses.mkdir(parents=True)
    for src in ["LICENSE", "THIRD-PARTY.txt", "Apache-2.0.txt", "COPYRIGHT-library.html"]:
        file = Path(shutil.which("shiki")).parent / src
        if file.exists():
            shutil.copy(file, licenses)
    archive = Path(shutil.make_archive(str(target / pkg), "zip", work, pkg))
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    Path(str(archive) + ".sha256").write_text(f"{digest}  {archive.name}\n")
