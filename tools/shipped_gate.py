#!/usr/bin/env python3
"""Gate C (metrics half): audit the SHIPPED GLBs, fail on regression.

Runs tools/audit_arms.py logic over street/chars/*.glb and
street/chars/crowd/*.glb exactly as served (meshopt auto-unpacked with
the phone decoder; decimation/quantisation included). Source-model
numbers no longer count as verification.

  python3 tools/shipped_gate.py                  # vs tools/shipped_baseline.json
  python3 tools/shipped_gate.py --write-baseline # regenerate baseline (review diff!)
  python3 tools/shipped_gate.py --only waiter    # subset by substring
  python3 tools/shipped_gate.py --samples 13     # denser clip sampling

Regression = worst arm_spikes / spikes / cliffs up by more than
max(2, 10%), bind_err > 0.01, hand_gap_delta up by > 0.005, a shipped
file missing from baseline (or vice versa). Improvements pass and are
reported; update the baseline in the same commit as a fix so the next
regression is measured against the improved body.
"""
import argparse, json, os, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "tools"))

def shipped_files():
    return sorted(str(p.relative_to(REPO))
                  for p in (REPO / "street/chars").rglob("*.glb"))

def metrics(rel, samples):
    from audit_arms import audit
    r = audit(str(REPO / rel), samples=samples)
    rows = r["rows"]
    return rel, {
        "tris": r["tris"], "bind_err": r["bind_err"],
        "cliffs": r["cliffs"], "cliff_max": r["cliff_max"],
        "worst_spikes": max((x["spikes"] for x in rows), default=0),
        "worst_arm_spikes": max((x["arm_spikes"] for x in rows), default=0),
        "worst_clip": max(rows, key=lambda x: x["arm_spikes"])["clip"] if rows else None,
        "max_stretch": max((x["max_stretch"] for x in rows), default=0),
        "max_hand_gap_delta": max((x["hand_gap_delta"] for x in rows), default=0),
        "clips": sorted(x["clip"] for x in rows),
    }

def regressed(key, base, now):
    if key in ("worst_spikes", "worst_arm_spikes", "cliffs"):
        return now > base + max(2, round(base * 0.10))
    if key == "bind_err":
        return now > 0.01 and now > base + 0.005
    if key == "max_hand_gap_delta":
        return now > base + 0.005
    return False

def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--baseline", default=str(REPO / "tools/shipped_baseline.json"))
    ap.add_argument("--write-baseline", action="store_true")
    ap.add_argument("--only", help="substring filter, e.g. waiter or crowd/")
    ap.add_argument("--samples", type=int, default=7,
                    help="clip samples per audit (baseline generated with 7)")
    ap.add_argument("--jobs", type=int, default=min(4, os.cpu_count() or 1))
    a = ap.parse_args()
    files = [f for f in shipped_files() if not a.only or a.only in f]
    if not files:
        print("FAIL no shipped GLBs matched")
        return 1
    with ProcessPoolExecutor(max_workers=a.jobs) as ex:
        now = dict(ex.map(metrics, files, [a.samples] * len(files)))
    for rel in files:
        m = now[rel]
        print(f"{rel:38s} tris={m['tris']:6d} bind_err={m['bind_err']:.4f} "
              f"cliffs={m['cliffs']:4d} worst_spikes={m['worst_spikes']:4d} "
              f"worst_arm={m['worst_arm_spikes']:4d} ({m['worst_clip']}) "
              f"maxSt={m['max_stretch']:.2f} gapD={m['max_hand_gap_delta']:.4f}")
    if a.write_baseline:
        if a.only:
            print("FAIL --write-baseline needs the full file set (drop --only)")
            return 1
        Path(a.baseline).write_text(json.dumps(
            {"samples": a.samples, "files": now}, indent=1, sort_keys=True) + "\n")
        print(f"baseline written: {a.baseline} ({len(now)} files, samples={a.samples})")
        return 0
    if not Path(a.baseline).exists():
        print(f"FAIL no baseline at {a.baseline}; run --write-baseline")
        return 1
    base_doc = json.loads(Path(a.baseline).read_text())
    base = base_doc["files"]
    if base_doc.get("samples") != a.samples:
        print(f"WARN baseline samples={base_doc.get('samples')} != {a.samples}; "
              "metrics may not be comparable")
    bad = []
    for rel in files:
        if rel not in base:
            bad.append(f"{rel}: not in baseline (new shipped file; "
                       "audit it and --write-baseline)")
            continue
        for key in ("worst_spikes", "worst_arm_spikes", "cliffs",
                    "bind_err", "max_hand_gap_delta"):
            if regressed(key, base[rel][key], now[rel][key]):
                bad.append(f"{rel}: {key} {base[rel][key]} -> {now[rel][key]}")
        lost = set(base[rel]["clips"]) - set(now[rel]["clips"])
        if lost:
            bad.append(f"{rel}: clips lost {sorted(lost)}")
    if not a.only:
        for rel in sorted(set(base) - set(now)):
            bad.append(f"{rel}: in baseline but missing on disk")
    for b in bad:
        print("GATE FAIL", b)
    print("FAIL shipped metrics regressed" if bad else
          f"PASS shipped metrics within baseline ({len(files)} files)")
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(main())
