"""Cross-check device charge models. Optionally write the guide CSV."""
import bisect
import csv
import io
import math
from pathlib import Path
import subprocess
import sys
import tempfile

from compare_devices import ROOT, compare


def simulate(text, tolerance):
    result = subprocess.check_output(
        [ROOT / "kairo", "--rtol", tolerance, "-"], input=text, text=True)
    rows = list(csv.DictReader(io.StringIO(result)))
    assert len(rows) == 201
    for i, row in enumerate(rows):
        assert abs(float(row["time_s"]) - i*2e-9) < 1e-15
        assert abs(float(row["I(rc)"]) - float(row["I(q1)"])) < 1e-10
    return [float(r["V(out)"]) for r in rows]


def reference(text, times):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "reference.cir"
        path.write_text(text.split(".tran")[0] + """
.options reltol=1e-8 vntol=1e-10 abstol=1e-14
.control
set wr_singlescale
set wr_vecnames
set numdgt=15
tran 50p 400n 0 50p
wrdata output.dat v(out)
.endc
.end
""")
        subprocess.run(["ngspice", "-n", "-b", path], cwd=tmp,
                       stdout=subprocess.DEVNULL, check=True)
        data = (Path(tmp) / "output.dat").read_text().splitlines()[1:]
        x, y = zip(*(map(float, line.split()) for line in data))
    assert x[0] == 0 and x[-1] >= times[-1]-1e-16
    values = []
    for t in times:
        i = max(1, min(len(x)-1, bisect.bisect_left(x, t)))
        values.append(y[i-1] + (y[i]-y[i-1])*(t-x[i-1])/(x[i]-x[i-1]))
    return values


def crossing_ns(values):
    for n, (a, b) in enumerate(zip(values, values[1:])):
        if a < 2.5 <= b:
            return 2*(n+(2.5-a)/(b-a))
    raise AssertionError("no rising edge")


def main():
    compare("body", ["V(out)"], 1e-6)
    compare("parasitics", ["V(out)_re", "V(out)_im"], 1e-6)
    compare("bandwidth", ["V(out)_re", "V(out)_im"], 1e-5)
    text = (ROOT / "circuits/storage.cir").read_text()
    times = [n*2e-9 for n in range(201)]
    ref = reference(text, times)
    off = simulate(text.replace("TF=2n TR=50n", "TF=0 TR=0"), "0.001")
    normal = simulate(text, "0.001")
    tight = simulate(text, "1e-5")
    print("2.5 V crossing (ns), TF=TR=0 / default / tight / ngspice:",
          *(round(crossing_ns(series), 5) for series in [off, normal, tight, ref]))
    assert crossing_ns(normal) - crossing_ns(off) > 100
    assert abs(crossing_ns(tight)-crossing_ns(ref)) < 0.5
    peaks = []
    for series in (normal, tight):
        assert all(map(math.isfinite, series))
        peaks.append(max(abs(v-r) for v,r in zip(series,ref)))
    print("Storage, max absolute difference (V):", peaks)
    assert peaks[0] < 0.02 and peaks[1] < min(0.005, peaks[0])
    if len(sys.argv) == 2:
        with open(sys.argv[1], "w", newline="") as f:
            writer = csv.writer(f, lineterminator="\n")
            writer.writerow(["time_s","no_diffusion_V","default_V","tight_V","ngspice_V"])
            for row in zip(times, off, normal, tight, ref):
                writer.writerow([f"{x:.10g}" for x in row])


if __name__ == "__main__":
    main()
