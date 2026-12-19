#!/usr/bin/env python3
"""Gate A: served-vs-repo hash check (integration.md §4).

Fetches from GitHub Pages and sha256-compares every shipped character GLB
(street/chars/**/*.glb, requested with the phone's ?v=<BUILD> cache key),
street/index.html, multiplayer/index.html (cache-busted ?r=<tip>),
multiplayer/mp.js?v=<stamp> and street/memories/memories.js. Optionally
adds every file changed vs a git ref. Polls until all match or timeout --
Pages took ~96-117s to serve a new tip during the audit, and responses
carry Cache-Control: max-age=600, so "pushed" is not "served".

Usage:
  python3 tools/served_hashes.py                 # one pass, exit 1 on mismatch
  python3 tools/served_hashes.py --wait 300      # poll up to 5 min (the gate)
  python3 tools/served_hashes.py --changed-vs <ref>
  python3 tools/served_hashes.py --local-only    # print repo baseline table
  python3 tools/served_hashes.py --json out.json

Only call a tip "live" when this exits 0 for that tip; announce tip hash
+ BUILD + this table (Gate E). A push after announcing invalidates it.
"""
import argparse, hashlib, json, re, subprocess, sys, time
import urllib.request, urllib.error
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DEFAULT_BASE = "https://frankwu0405.github.io/2026Christmas"

def sha(b):
    return hashlib.sha256(b).hexdigest()

def git(*args):
    r = subprocess.run(["git", "-C", str(REPO), *args],
                       capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ""

def collect(a):
    """-> list of (rel_path, url_suffix) to compare."""
    src = (REPO / "street/src.html").read_text(encoding="utf-8")
    build = re.search(r"const BUILD = '([^']+)'", src).group(1)
    tip = git("rev-parse", "--short", "HEAD") or "unknown"
    mp = (REPO / "multiplayer/index.html").read_text(encoding="utf-8")
    stamp = re.search(r"mp\.js\?v=([0-9a-f]+)", mp)
    items = {}
    for p in sorted((REPO / "street/chars").rglob("*.glb")):
        rel = str(p.relative_to(REPO))
        items[rel] = f"?v={build}"          # the exact URL the phone fetches
    items["street/index.html"] = f"?r={tip}"
    items["multiplayer/index.html"] = f"?r={tip}"
    items["multiplayer/mp.js"] = f"?v={stamp.group(1)}" if stamp else ""
    items["street/memories/memories.js"] = f"?r={tip}"
    if a.changed_vs:
        for rel in git("diff", "--name-only", f"{a.changed_vs}...HEAD").splitlines():
            if rel and (REPO / rel).is_file() and rel not in items:
                items[rel] = f"?r={tip}"
    for rel in a.file or []:
        items[rel] = f"?r={tip}"
    return build, tip, sorted(items.items())

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "served-hashes-gate"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read(), r.headers.get("Last-Modified"), r.headers.get("Cache-Control")

def one_pass(base, items):
    rows = []
    for rel, suffix in items:
        local = (REPO / rel).read_bytes()
        row = {"file": rel, "url": f"{base}/{rel}{suffix}",
               "local_bytes": len(local), "local_sha256": sha(local)}
        try:
            live, lm, cc = fetch(row["url"])
            row.update(live_bytes=len(live), live_sha256=sha(live),
                       last_modified=lm, cache_control=cc,
                       match=(live == local))
        except Exception as e:  # noqa: BLE001 - report, gate fails below
            row.update(match=False, error=str(e))
        rows.append(row)
    return rows

def report(build, tip, rows):
    print(f"tip={tip} BUILD={build} files={len(rows)} "
          f"matched={sum(r['match'] for r in rows)}/{len(rows)}")
    for r in rows:
        mark = "OK  " if r["match"] else "DIFF"
        live = r.get("live_sha256", "")[:12] or r.get("error", "")[:40]
        print(f"{mark} {r['file']:42s} {r['local_bytes']:>9d}B "
              f"repo={r['local_sha256'][:12]} live={live} "
              f"LM={r.get('last_modified') or '-'} CC={r.get('cache_control') or '-'}")

def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--base-url", default=DEFAULT_BASE)
    ap.add_argument("--wait", type=int, default=0,
                    help="poll until all match, up to N seconds")
    ap.add_argument("--interval", type=int, default=15)
    ap.add_argument("--changed-vs", help="also compare files changed vs this git ref")
    ap.add_argument("--file", action="append", help="extra repo-relative file (repeatable)")
    ap.add_argument("--local-only", action="store_true",
                    help="print repo baseline hashes, no network")
    ap.add_argument("--json")
    a = ap.parse_args()
    build, tip, items = collect(a)
    if a.local_only:
        rows = [{"file": rel, "local_bytes": len((REPO / rel).read_bytes()),
                 "local_sha256": sha((REPO / rel).read_bytes()), "match": True}
                for rel, _ in items]
        report(build, tip, rows)
        if a.json:
            Path(a.json).write_text(json.dumps(
                {"tip": tip, "build": build, "rows": rows}, indent=1))
        return 0
    deadline = time.time() + a.wait
    while True:
        rows = one_pass(a.base_url.rstrip("/"), items)
        report(build, tip, rows)
        if all(r["match"] for r in rows):
            print("PASS served == repo for every gated file")
            break
        if time.time() >= deadline:
            print("FAIL served != repo (Pages lag, stale cache key, or "
                  "unpushed tip) -- do not announce live")
            if a.json:
                Path(a.json).write_text(json.dumps(
                    {"tip": tip, "build": build, "rows": rows}, indent=1))
            return 1
        print(f"... polling again in {a.interval}s "
              f"({int(deadline - time.time())}s left)")
        time.sleep(a.interval)
    if a.json:
        Path(a.json).write_text(json.dumps(
            {"tip": tip, "build": build, "rows": rows}, indent=1))
    return 0

if __name__ == "__main__":
    sys.exit(main())
