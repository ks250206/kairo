"""Compare each transistor example with ngspice on the same bias/frequency grid."""
import csv
import io
import math
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def compare(name, columns, limit):
    path = ROOT / "circuits" / (name + ".cir")
    text = subprocess.check_output([ROOT / "kairo", path], text=True)
    actual = list(csv.DictReader(io.StringIO(text)))
    with tempfile.TemporaryDirectory() as tmp:
        deck = Path(tmp) / "reference.cir"
        deck.write_text(path.read_text().removesuffix(".end\n") + """
.options reltol=1e-9 vntol=1e-10 abstol=1e-14
.control
set wr_singlescale
set wr_vecnames
set numdgt=15
run
wrdata compare.dat v(out)
.endc
.end
""")
        subprocess.run(["ngspice", "-n", "-b", deck], cwd=tmp,
                       stdout=subprocess.DEVNULL, check=True)
        data = (Path(tmp) / "compare.dat").read_text().splitlines()[1:]
    assert len(actual) == len(data) > 1
    errors = []
    for row, line in zip(actual, data):
        axis, *ref = map(float, line.split())
        assert math.isclose(float(next(iter(row.values()))), axis, abs_tol=1e-12)
        assert len(ref) == len(columns)
        delta = math.hypot(*(float(row[key])-x for key, x in zip(columns, ref)))
        assert math.isfinite(delta)
        errors.append(delta)
    print(f"{name}: {len(errors)} samples, max absolute difference {max(errors):.6g} V")
    assert max(errors) < limit


if __name__ == "__main__":
    for example in ("mosfet", "cmos"):
        compare(example, ["V(out)"], 1e-6)
    compare("pnp", ["V(out)"], 1e-5)
    compare("bjt", ["V(out)_re", "V(out)_im"], 1e-5)
    compare("advanced/rolloff", ["V(out)_re", "V(out)_im"], 1e-5)
    compare("advanced/velocity", ["V(out)"], 1e-6)
    compare("advanced/zener", ["V(out)"], 1e-6)
