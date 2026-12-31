"""Run the same source sweeps and measurement decks through kairo and ngspice."""
import csv
import io
import math
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CIRCUITS = ROOT / "circuits"


def run(name, *options):
    output = subprocess.check_output([ROOT / "kairo", *options, CIRCUITS / name], text=True)
    return list(csv.DictReader(io.StringIO(output)))


def measurements(name, tolerances):
    report = subprocess.check_output(["ngspice", "-n", "-b", name], cwd=CIRCUITS, text=True)
    actual = {r["measurement"]: float(r["value"]) for r in run(name)}
    assert actual.keys() == tolerances.keys()
    for key, limit in tolerances.items():
        m = re.search(rf"^{key}\s*=\s*([+0-9.eE-]+)", report, re.M)
        assert m, (key, report)
        expected = float(m[1])
        print(f"{key}: kairo={actual[key]:.9g} ngspice={expected:.9g}")
        assert abs(actual[key]-expected) < limit


def sweep():
    name = "controlled.cir"
    actual = run(name)
    with tempfile.TemporaryDirectory() as tmp:
        deck = Path(tmp) / name
        deck.write_text((CIRCUITS / name).read_text().removesuffix(".end\n") + """
.options reltol=1e-9 abstol=1e-14 vntol=1e-10
.control
set wr_singlescale
set numdgt=15
run
wrdata sweep.dat v(a) v(b) v(c) v(d) v(out) v(load)
.endc
.end
""")
        subprocess.run(["ngspice", "-n", "-b", deck], cwd=tmp,
                       stdout=subprocess.DEVNULL, check=True)
        reference = (Path(tmp) / "sweep.dat").read_text().splitlines()
    assert len(actual) == len(reference) == 81
    errors = []
    for row, sample in zip(actual, reference):
        bias, *values = map(float, sample.split())
        assert math.isclose(float(row["sweep_v1"]), bias, abs_tol=1e-12)
        assert len(values) == 6
        for node, expected in zip(["a", "b", "c", "d", "out", "load"], values):
            errors.append(abs(float(row[f"V({node})"])-expected))
    print(f"Controlled sources: {len(errors)} comparisons, max error {max(errors):.5g} V")
    assert max(errors) < 1e-8


if __name__ == "__main__":
    sweep()
    measurements("gear.cir", {"delay": 2e-7, "avg_power": 2e-7, "peak": 1e-5})
    measurements("measure.cir", {"cutoff": 0.01, "phase": 1e-6, "gain_db": 1e-6})
    wave = run("gear.cir", "--wave")
    assert len(wave) == 1001
    assert abs(float(wave[-1]["V(out)"])-0.992516) < 1e-5
