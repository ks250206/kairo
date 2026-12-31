"""Compare signal values at physical times, independent of solver step choices."""
from bisect import bisect_left
from pathlib import Path
import csv
import io
import math
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def run(name, *opts):
    contents = subprocess.check_output([ROOT / "kairo", *opts, ROOT / "circuits/advanced" / (name + ".cir")], text=True)
    return list(csv.DictReader(io.StringIO(contents.lower())))


def at(rows, t, key):
    axis = "time_s" if "time_s" in rows[0] else "time"
    xs = [float(row[axis]) for row in rows]
    assert xs[0] <= t <= xs[-1]
    i = bisect_left(xs, t)
    if xs[i] == t:
        return float(rows[i][key])
    left, right = float(rows[i-1][key]), float(rows[i][key])
    return left + (right-left)*(t-xs[i-1])/(xs[i]-xs[i-1])


def check(name, samples, keys, tolerance):
    actual = run(name)
    ref = run(name, "--engine", "ngspice")
    err = max(abs(at(actual, t, key) - at(ref, t, key)) for t in samples for key in keys)
    print(f"{name}: {len(samples)*len(keys)} samples, max error {err:.5g} V")
    assert err < tolerance


if __name__ == "__main__":
    # The Shiki sample grid includes all four exact breakpoints. Interpolate
    # that trace to the adaptive reference times, not across ngspice's corners.
    line = run("line")
    reference = run("line", "--engine", "ngspice")
    errors = []
    for row in reference:
        t = float(row["time"])
        for key in ["v(in)", "v(out)"]:
            errors.append(abs(at(line, min(t, float(line[-1]["time_s"])), key) - float(row[key])))
    print(f"line: {len(errors)} samples, max error {max(errors):.5g} V")
    assert max(errors) < 1e-6
    check("switches", [1.5e-6, 1.8e-6, 3.5e-6, 3.9e-6], ["v(out)", "v(aux)"], 1e-6)
    check("mixed", [0.8e-6, 1.6e-6, 2.5e-6, 3.5e-6], ["v(q)", "v(both)", "v(either)"], 1e-5)
    pz = run("leadlag")
    ref = run("leadlag", "--engine", "ngspice")[0]
    assert len(pz) == 2
    for row in pz:
        assert math.isclose(float(row["real_per_s"]), float(ref[f"v({row['kind']}(1))_re"]), rel_tol=1e-8)
        assert float(row["imag_rad_per_s"]) == 0
    print("Lead-lag pole and zero OK")

    actual = run("transport")
    reference = run("transport", "--engine", "ngspice", "--rtol", "1e-9")
    assert len(actual) == len(reference) == 34
    for row, ref in zip(actual, reference):
        assert math.isclose(float(row["sweep_vg"]), float(ref["v(v-sweep)"]), abs_tol=1e-10)
    for name in ["d2", "d3", "collector", "base"]:
        key = f"v({name})"
        error = max(abs(float(row[key])-float(ref[key])) for row, ref in zip(actual, reference))
        print(f"transport {key}: {len(actual)} points, max error {error:.5g} V")
        assert error < 2e-6
