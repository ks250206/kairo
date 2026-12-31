"""Time native builds on the same RC ladder. Pass one or more kairo-core paths."""
import csv
import io
import json
import math
from pathlib import Path
from statistics import median
import subprocess
import sys
import tempfile
from time import perf_counter


def run(binary, work):
    start = perf_counter()
    data = subprocess.check_output([binary, "--policy", work / "policy.json", "--",
                                    "ladder.cir", "no"], text=True)
    elapsed = perf_counter() - start
    samples = list(csv.reader(io.StringIO(data)))
    return elapsed, [list(map(float, sample)) for sample in samples[1:]]


def benchmark(binaries):
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        (work / "policy.json").write_text(json.dumps({"files": {"root": directory, "allow": ["read"]}}))
        for n in [64, 256, 512]:
            sections = "".join(f"R{i} n{i-1} n{i} 1k\nC{i} n{i} 0 1u\n" for i in range(1, n+1))
            source = "V1 n0 0 PWL(0 1 5u 1.01)\n"
            (work / "ladder.cir").write_text(source + sections + f"R0 n{n} 0 1k\n.tran 1u 5u\n.end\n")
            baseline = None
            for binary in binaries:
                times = []
                for _ in range(5):
                    elapsed, rows = run(binary, work)
                    assert len(rows) == 6 and math.isclose(rows[0][n+1], 1/(n+1), abs_tol=1e-10)
                    assert rows[-1][2] > rows[0][2]
                    if baseline is None:
                        baseline = rows
                    for a, b in zip(rows, baseline):
                        assert len(a) == len(b) and max(abs(x-y) for x, y in zip(a, b)) < 1e-9
                    times.append(elapsed)
                print(f"{binary} {n} stages, median of 5: {median(times)*1000:.2f} ms", flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("usage: python3 tests/benchmark.py PATH/TO/bin/kairo-core [...]")
    benchmark(sys.argv[1:])
