"""Cross-check the half-wave rectifier with ngspice. No Python dependencies."""
import bisect
import csv
import io
import math
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CIRCUIT = ROOT / "circuits/rectifier.cir"


def reference():
    # The first line of the sample is a SPICE title comment.
    circuit = CIRCUIT.read_text().split(".tran")[0]
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "reference.cir"
        path.write_text(circuit + """.control
set wr_singlescale
set wr_vecnames
tran 1u 40m 0 1u
wrdata output.dat v(out)
.endc
.end
""")
        subprocess.run(["ngspice", "-n", "-b", path], cwd=tmp, check=True,
                       stdout=subprocess.DEVNULL)
        data = (Path(tmp) / "output.dat").read_text().splitlines()[1:]
        times, volts = zip(*(map(float, line.split()) for line in data))

    def interpolate(t):
        assert times[0] <= t <= times[-1] + 1e-14
        i = max(1, min(bisect.bisect_left(times, t), len(times) - 1))
        f = (t - times[i-1]) / (times[i] - times[i-1])
        return volts[i-1] + f * (volts[i] - volts[i-1])

    return interpolate


def simulate(*flags):
    text = subprocess.check_output([ROOT / "kairo", *flags, CIRCUIT], text=True)
    rows = list(csv.DictReader(io.StringIO(text)))
    assert len(rows) == 401
    for i, row in enumerate(rows):
        assert abs(float(row["time_s"]) - i * 1e-4) < 1e-14
        assert abs(float(row["I(d1)"]) - float(row["I(c1)"]) - float(row["I(rl)"])) < 1e-10
    return rows


def main():
    ref = reference()
    normal = simulate()
    tight = simulate("--rtol", "1e-5")
    samples = []
    for a, b in zip(normal, tight):
        t = float(a["time_s"])
        samples.append((t, float(a["V(in)"]), ref(t), float(a["V(out)"]), float(b["V(out)"])))
    peaks = []
    for col, name in [(3, "default"), (4, "tight")]:
        errors = [abs(s[col] - s[2]) for s in samples]
        rms = math.sqrt(sum(x*x for x in errors)/len(errors))
        peaks.append(max(errors))
        print(f"{name}: {len(samples)} samples, max={max(errors):.8g} V, RMS={rms:.8g} V")
    assert peaks[0] < 0.008 and peaks[1] < min(peaks[0], 0.002)
    if len(sys.argv) == 2:
        with open(sys.argv[1], "w", newline="") as f:
            out = csv.writer(f, lineterminator="\n")
            out.writerow(["time_s", "vin_V", "ngspice_V", "kairo_V", "tight_V"])
            out.writerows([f"{x:.10g}" for x in row] for row in samples)


if __name__ == "__main__":
    main()
