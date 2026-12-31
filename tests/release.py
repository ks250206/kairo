"""Numerical checks for the optional adapters and v0.6 example circuits."""
import csv
import io
import json
import math
from pathlib import Path
import subprocess
import tempfile
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]


def run(file, *options, text=None):
    return subprocess.check_output([ROOT / "kairo", *options, file], input=text, text=True, cwd=ROOT)


def rows(file, *args):
    return list(csv.DictReader(io.StringIO(run("circuits/" + file + ".cir", *args))))


def advanced(name):
    return rows("advanced/" + name, "--engine", "ngspice")


def at(data, t, key):
    return float(min(data, key=lambda r: abs(float(r["time"]) - t))[key])


def test_models():
    sweep = advanced("models")
    for key in ("v(d2)", "v(d3)", "v(d4)", "v(collector)"):
        assert float(sweep[0][key]) > 3.29 and float(sweep[-1][key]) < 3.2
    switches = advanced("switches")
    for key in ("v(out)", "v(aux)"):
        assert at(switches, 1.5e-6, key) < 0.01
        assert at(switches, 1.8e-6, key) > 4.9
        assert at(switches, 3.5e-6, key) > 4.9
        assert at(switches, 3.9e-6, key) < 0.01
    mixed = advanced("mixed")
    assert at(mixed, 0.8e-6, "v(q)") < 0.01
    assert at(mixed, 2.5e-6, "v(q)") > 0.99
    assert at(mixed, 3.5e-6, "v(q)") < 0.01
    line = advanced("line")
    assert abs(at(line, 5e-9, "v(out)")) < 1e-5
    assert abs(at(line, 7e-9, "v(out)") - 0.5) < 1e-5
    lead = advanced("leadlag")[0]
    assert math.isclose(float(lead["v(pole(1))_re"]), -2000.0, rel_tol=1e-6)
    assert math.isclose(float(lead["v(zero(1))_re"]), -1000.0, rel_tol=1e-6)
    macro = float(advanced("feedback")[0]["v(out)"])
    assert math.isclose(macro, float(rows("advanced/feedback")[0]["V(out)"]), rel_tol=1e-7)
    pole = advanced("poles")
    assert math.isclose(float(next(iter(pole[0].values()))), -1000.0, rel_tol=1e-6)
    assert abs(float(rows("thermal")[-1]["V(rise)"]) - 21.65) < 0.02
    print("MOS2/3, BSIM4, BJT, switches, mixed signal, transmission line, pole and heating OK")


def compare():
    for filename, kairo, ng, tolerance in [
        ("noise", "output_V_per_sqrt_Hz", "onoise_spectrum", 1e-5),
        ("advanced/transformer", "V(out)_mag", "v(out)_mag", 1e-8),
    ]:
        actual = rows(filename)
        ref = rows(filename, "--engine", "ngspice")
        assert len(actual) == len(ref) > 10
        for a, b in zip(actual, ref):
            assert math.isclose(float(a["frequency_Hz"]), float(b["frequency"]), rel_tol=1e-8)
        err = max(abs(float(a[kairo]) / float(b[ng]) - 1) for a, b in zip(actual, ref))
        print(f"{filename}: {len(actual)} points, max relative error {err:.4g}")
        assert err < tolerance


def adapters():
    assert math.isclose(float(rows("corner")[0]["I(r1)"]), 1 / 1200)
    cases = rows("tolerance")
    parallel = rows("tolerance", "--jobs", "2")
    assert len(cases) == len(parallel) == 6
    for a, b in zip(cases, parallel):
        assert {k: float(v) for k, v in a.items()} == {k: float(v) for k, v in b.items()}
    sample = json.loads(run("circuits/monte.cir", "--format", "json"))
    assert len(sample["rows"]) == 32 and all(950 <= row[0] <= 1050 for row in sample["rows"])
    plot = run("circuits/filter.cir", "--format", "svg", "--trace", "V(out)_mag")
    assert ElementTree.fromstring(plot).tag.endswith("svg")
    spice = run("circuits/divider.xml", "--kicad")
    result = run("-", text=spice)
    assert math.isclose(float(result.splitlines()[1].split(",")[1]), 10 / 3)
    with tempfile.TemporaryDirectory() as temp:
        raw = run("circuits/filter.cir", "--format", "raw")
        Path(temp, "ac.raw").write_text(raw)
        commands = "* readback\n.control\nload ac.raw\nprint mag(v(out))[0]\nquit\n.endc\n.end\n"
        proc = subprocess.run(["ngspice", "-n", "-b"], cwd=temp, input=commands,
                              capture_output=True, text=True, check=True)
        assert "mag(v(out))[0]" in proc.stdout and "Error" not in proc.stderr, proc
    print("CLI: .lib, .func, parallel sweeps, Monte Carlo, JSON, SVG, KiCad XML and RAW readback OK")


if __name__ == "__main__":
    test_models()
    compare()
    adapters()
