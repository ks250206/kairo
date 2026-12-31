"""Optional CLI adapters. Netlist expansion and sweep generation live in Shiki."""
import argparse
import csv
import html
import io
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

KAIRO = Path(__file__).resolve().parents[1] / "kairo"


def command(argv, **kwargs):
    result = subprocess.run(argv, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            timeout=180, **kwargs)
    if result.returncode:
        raise ValueError((result.stderr or result.stdout).strip()[-2000:])
    return result


def cases(args):
    data = command([KAIRO, "--cases", *(["--title"] if args.title else []),
                    "--", args.file]).stdout
    stream = io.StringIO(data)
    while count := stream.readline():
        names = stream.readline().strip()
        values = stream.readline().strip()
        deck = "".join(stream.readline() for _ in range(int(count)))
        yield (names.split(",") if names else [], values.split(",") if values else [], deck)


def from_raw(text):
    """Read the first ngspice ASCII plot. Noise also has an integrated plot."""
    headers, sep, values = text.partition("Values:\n")
    if not sep:
        raise ValueError("ngspice returned no ASCII plot")
    fields, table = headers.split("Variables:\n", 1)
    labels = [line.split()[1] for line in table.splitlines() if line.strip()]
    points = int(re.search(r"No. Points:\s*(\d+)", fields)[1])
    if points < 1 or not labels:
        raise ValueError("empty ngspice result")
    ac = "Flags: complex" in fields
    names = []
    for name in labels:
        if ac and name.lower() != "frequency":
            names.extend(name + s for s in ("_re", "_im", "_mag", "_deg"))
        else:
            names.append(name)
    data = iter(values.split())
    rows = []
    for j in range(points):
        if next(data, "") != str(j):
            raise ValueError("truncated ngspice plot")
        row = []
        for name in labels:
            pieces = next(data, "").split(",")
            a = float(pieces[0])
            if ac and name.lower() != "frequency":
                b = float(pieces[1])
                row.extend([a, b, math.hypot(a, b), math.degrees(math.atan2(b, a))])
            else:
                row.append(a)
        if not all(map(math.isfinite, row)):
            raise ValueError("non-finite ngspice sample")
        rows.append(row)
    return names, rows


def ngspice(deck, args):
    # This is an opt-in local tool, not a sandbox. No control language or
    # additional file directives are needed after Shiki's .lib expansion.
    analyses = 0
    lines = ["* kairo 0.6"]
    for line in deck.splitlines():
        clean = line.strip().lower()
        if not clean or clean.startswith("*"):
            continue
        key = clean.split()[0]
        if key in (".op", ".tran", ".dc", ".ac", ".tf", ".sens", ".pz", ".noise"):
            analyses += 1
        elif key.startswith(".") and key not in {
            ".model", ".subckt", ".ends", ".end", ".param", ".func", ".temp",
            ".options", ".option", ".ic", ".nodeset", ".save", ".title", ".global",
        }:
            if args.wave and key in (".measure", ".meas", ".four", ".fft"):
                continue
            raise ValueError(f"{key} not supported in ngspice adapter")
        if key == ".end":
            break
        if key == ".title":
            continue
        lines.append(line)
    if analyses > 1:
        raise ValueError("expected one analysis")
    if not analyses:
        lines.append(".op")
    if args.rtol is not None:
        lines.append(f".options reltol={args.rtol}")
    lines.append(".end")
    with tempfile.TemporaryDirectory() as work:
        Path(work, "deck.cir").write_text("\n".join(lines) + "\n")
        proc = command(["ngspice", "-n", "-b", "-r", "plot.raw", "deck.cir"],
                       cwd=work, env={**os.environ, "SPICE_ASCIIRAWFILE": "1"},
                       stdin=subprocess.DEVNULL)
        log = proc.stderr + proc.stdout
        if re.search(r"(?i)aborted|error:|timestep too small|unrecognized parameter|unknown parameter", log):
            raise ValueError(log[-2000:])
        raw = Path(work, "plot.raw").read_text()
        if args.format == "raw":
            return raw
        return from_raw(raw)


def number(x):
    try:
        v = float(x)
    except ValueError:
        return x
    if not math.isfinite(v):
        raise ValueError("non-finite sample")
    return v


def groups(batch, jobs):
    # One Shiki process per contiguous group, preserving case order.
    size = (len(batch) + jobs - 1) // jobs
    for start in range(0, len(batch), size):
        chunks = []
        for names, values, deck in batch[start:start + size]:
            chunks.extend([str(deck.count("\n")), ",".join(names), ",".join(values), deck[:-1]])
        yield [], [], "\n".join(chunks) + "\n"


def shiki(deck, args):
    opts = ["--wave"] if args.wave else []
    if args.rtol is not None:
        opts += ["--rtol", str(args.rtol)]
    if args.chunk:
        opts.append("--chunk")
    data = command([KAIRO, *opts, "-"], input=deck).stdout
    rows = csv.reader(io.StringIO(data))
    labels = next(rows)
    return labels, [[number(x) for x in row] for row in rows]


def to_raw(names, rows):
    if any(isinstance(x, str) for r in rows for x in r):
        raise ValueError("RAW needs numeric waveforms. Try --wave")
    axis = names[0]
    ac = axis == "frequency_Hz" and names[1].endswith("_re")
    fields = []
    for i, name in enumerate(names):
        if ac and i and (i - 1) % 4:
            continue
        key = name.removesuffix("_re") if ac else name
        kind = "current" if key.startswith("I(") else "voltage"
        if key in ("time_s", "frequency_Hz"):
            key = kind = key.split("_")[0]
        fields.append((i, key, kind))
    plot = "AC Analysis" if ac else "Transient Analysis" if axis == "time_s" else (
        "DC transfer characteristic" if axis.startswith("sweep_") else "Operating Point")
    header = ["Title: kairo", f"Plotname: {plot}", "Flags: " + ("complex" if ac else "real"),
              f"No. Variables: {len(fields)}", f"No. Points: {len(rows)}", "Variables:"]
    header.extend(f"\t{j}\t{name}\t{kind}" for j, (_, name, kind) in enumerate(fields))
    header.append("Values:")
    for j, row in enumerate(rows):
        samples = [str(row[i]) + (f",{row[i+1] if i else 0}" if ac else "") for i, _, _ in fields]
        header.append(str(j) + "\t" + "\n\t".join(samples))
    return "\n".join(header) + "\n"


def svg(names, rows, trace):
    if len(rows) < 2:
        raise ValueError("SVG needs at least two samples")
    if trace:
        col = [s.lower() for s in names].index(trace.lower())
    else:
        col = next((i for i, label in enumerate(names)
                    if label.lower() in ("v(out)_mag", "v(out)")), 1)
    xs, ys = [float(r[0]) for r in rows], [float(r[col]) for r in rows]
    lo, hi, low, high = min(xs), max(xs), min(ys), max(ys)
    points = " ".join(f"{90+665*(x-lo)/(hi-lo or 1):.3f},{285-225*(y-low)/(high-low or 1):.3f}"
                      for x, y in zip(xs, ys))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 355">
<rect width="800" height="355" fill="#f6faf9"/>
<g fill="#162e31" font-family="monospace" font-size="15">
<text x="90" y="32">{html.escape(names[col])}</text>
<text x="420" y="337" text-anchor="middle">{html.escape(names[0])}</text>
<text x="85" y="62" text-anchor="end">{high:.4g}</text>
<text x="85" y="287" text-anchor="end">{low:.4g}</text>
<text x="90" y="310">{lo:.5g}</text><text x="755" y="310" text-anchor="end">{hi:.5g}</text></g>
<path d="M90 60V285H755" fill="none" stroke="#78938e"/>
<polyline points="{points}" fill="none" stroke="#007464" stroke-width="2.5"/></svg>
'''


def kicad(file):
    """Eeschema XML netlists, with explicit two-terminal pin order."""
    doc = ET.parse(sys.stdin if file == "-" else file).getroot()
    pins = {}
    for net in doc.findall("./nets/net"):
        name = net.attrib["name"]
        node = "0" if name.lower() in ("0", "gnd", "/gnd") else "n" + net.attrib["code"]
        if not re.fullmatch(r"0|n[0-9]+", node):
            raise ValueError("bad net code")
        for pin in net.findall("node"):
            pins[pin.attrib["ref"], pin.attrib["pin"]] = node
    lines = ["* KiCad XML netlist"]
    for comp in doc.findall("./components/comp"):
        ref = comp.attrib["ref"]
        if not re.fullmatch("[RCLVIrclvi][0-9]+", ref):
            raise ValueError(f"unsupported KiCad reference {ref}, use KiCad SPICE export")
        value = comp.findtext("value", "").strip().replace("μ", "u").replace("µ", "u")
        value = re.sub(r"(?i)(?<=\d)R(\d+)$", r".\1", value)
        value = re.sub(r"(?i)(?<=\d)([kmunp])([0-9]+)$", r".\2\1", value)
        value = re.sub(r"(?i)(ohm|Ω|V|A|H|F)$", "", value)
        if not re.fullmatch(r"[+\-0-9.eE]+(?i:meg|[tgkmunpf])?", value):
            raise ValueError(f"invalid KiCad value {value}")
        lines.append(f"{ref} {pins[ref,'1']} {pins[ref,'2']} {value}")
    if len(lines) == 1:
        raise ValueError("expected KiCad XML netlist")
    print("\n".join(lines + [".op", ".end"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--engine", choices=["shiki", "ngspice"], default="shiki")
    parser.add_argument("--jobs", type=int, default=1)
    parser.add_argument("--format", choices=["csv", "json", "svg", "raw"], default="csv")
    parser.add_argument("--trace")
    parser.add_argument("--rtol", type=float)
    for option in ("wave", "title", "kicad"):
        parser.add_argument("--" + option, action="store_true")
    parser.add_argument("file")
    args = parser.parse_args()
    if args.kicad:
        return kicad(args.file)
    if not 1 <= args.jobs <= 32 or args.rtol is not None and not 0 < args.rtol < 1:
        parser.error("expected 1..32 jobs and 0 < rtol < 1")
    batch = list(cases(args))
    if args.format in ("raw", "svg") and len(batch) != 1:
        parser.error("RAW and SVG need a single case")
    args.chunk = args.engine == "shiki" and len(batch) > 1
    if args.chunk:
        batch = list(groups(batch, args.jobs))
    engine = shiki if args.engine == "shiki" else ngspice
    names, rows = [], []
    with ThreadPoolExecutor(args.jobs) as pool:
        for (labels, params, _), result in zip(batch, pool.map(lambda c: engine(c[2], args), batch)):
            if isinstance(result, str):
                sys.stdout.write(result)
                return
            fields, samples = result
            if names and names != labels + fields:
                raise ValueError("inconsistent columns")
            names = labels + fields
            rows.extend([list(map(float, params)) + sample for sample in samples])
    if args.format == "raw":
        sys.stdout.write(to_raw(names, rows))
    elif args.format == "json":
        print(json.dumps(dict(columns=names, rows=rows), allow_nan=False))
    elif args.format == "svg":
        sys.stdout.write(svg(names, rows, args.trace))
    else:
        csv.writer(sys.stdout, lineterminator="\n").writerows([names, *rows])


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, IndexError, ET.ParseError, subprocess.TimeoutExpired) as exc:
        sys.exit("kairo: " + str(exc))
