#!/usr/bin/env python3
"""Monotonic BUILD gate (integration.md Gate A / §3).

BUILD in street/src.html is the only GLB/texture cache key (?v=<BUILD>).
Rounds 11-13 shipped three GLB fix rounds under one BUILD, so phones kept
serving cached models. This gate makes that a hard failure:

  check --base <ref>   Fail if any *served* byte changed vs <ref> while
                       BUILD did not strictly increase. Also fail if
                       BUILD ever goes backwards, or if src/index/
                       multiplayer disagree on BUILD. Tools/docs-only
                       changes need no bump.
  bump [--dry-run]     Compute the next BUILD and rewrite it in lockstep
                       in street/src.html, street/index.html and
                       multiplayer/index.html (exactly one occurrence
                       each, asserted). --memories also increments
                       memories.js?v= in src+index+multiplayer and
                       vault.json?v= in street/memories/memories.js.
  show                 Print current BUILD + next BUILD.

BUILD format: YYYYMMDD + suffix letters (a..z, then aa, ab, ...).
Ordering is (date, suffix) lexicographic on that scheme; a bare date or
a numeric suffix is rejected so ordering can never become ambiguous.
Integrator-owned: bump once, at integration time, never per branch.
"""
import argparse, datetime, re, subprocess, sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BUILD_FILES = ["street/src.html", "street/index.html", "multiplayer/index.html"]
# Anything GitHub Pages serves from this repo. A change under these paths
# can reach Frank's phone, so it must ride a fresh BUILD cache key.
SERVED_PREFIXES = ("street/", "multiplayer/", "cozy/", "town/", "preview/",
                   "scenes/", "characters/", "outfits/")
SERVED_FILES = {"index.html"}
BUILD_RE = re.compile(r"const BUILD = '([0-9]{8}[a-z]+)'")

def parse_build(b):
    m = re.fullmatch(r"(\d{8})([a-z]+)", b or "")
    if not m:
        raise ValueError(f"BUILD {b!r} is not YYYYMMDD<letters>; ordering undefined")
    date, suffix = m.groups()
    datetime.date(int(date[:4]), int(date[4:6]), int(date[6:8]))  # validates
    n = 0
    for ch in suffix:
        n = n * 26 + (ord(ch) - 96)  # a=1 .. z=26, aa=27
    return (date, n)

def fmt_suffix(n):
    s = ""
    while n > 0:
        n, r = divmod(n - 1, 26)
        s = chr(97 + r) + s
    return s

def next_build(cur, today=None):
    date, n = parse_build(cur)
    today = (today or datetime.date.today()).strftime("%Y%m%d")
    if today > date:
        return today + "a"
    return date + fmt_suffix(n + 1)

def read_build(text, where):
    hits = BUILD_RE.findall(text)
    if len(hits) != 1:
        raise ValueError(f"{where}: expected exactly 1 BUILD, found {len(hits)}")
    parse_build(hits[0])
    return hits[0]

def current_builds():
    return {f: read_build((REPO / f).read_text(encoding="utf-8"), f)
            for f in BUILD_FILES}

def git(*args):
    return subprocess.run(["git", "-C", str(REPO), *args],
                          capture_output=True, text=True)

def build_at(ref):
    r = git("show", f"{ref}:street/src.html")
    if r.returncode != 0:
        raise ValueError(f"cannot read street/src.html at {ref}: {r.stderr.strip()}")
    return read_build(r.stdout, f"{ref}:street/src.html")

def changed_vs(ref):
    # Committed diff vs ref plus uncommitted worktree changes, so the gate
    # also works pre-commit on the integrator's machine.
    names = set()
    for args in (["diff", "--name-only", f"{ref}...HEAD"],
                 ["diff", "--name-only", "HEAD"],
                 ["diff", "--name-only", "--cached", "HEAD"],
                 ["ls-files", "--others", "--exclude-standard"]):
        r = git(*args)
        if r.returncode != 0:
            raise ValueError(f"git {' '.join(args)} failed: {r.stderr.strip()}")
        names.update(x for x in r.stdout.splitlines() if x)
    return sorted(names)

def is_served(path):
    return path in SERVED_FILES or path.startswith(SERVED_PREFIXES)

def cmd_show(_):
    builds = current_builds()
    for f, b in builds.items():
        print(f"{f}: BUILD={b}")
    cur = builds[BUILD_FILES[0]]
    print(f"next: {next_build(cur)}")
    return 0 if len(set(builds.values())) == 1 else 1

def cmd_check(a):
    builds = current_builds()
    if len(set(builds.values())) != 1:
        print(f"FAIL BUILD disagreement across generated chain: {builds}")
        return 1
    cur = builds[BUILD_FILES[0]]
    base = build_at(a.base)
    changed = changed_vs(a.base)
    served = [p for p in changed if is_served(p)]
    print(f"BUILD base({a.base})={base} current={cur} "
          f"changed={len(changed)} served_changed={len(served)}")
    for p in served[:40]:
        print(f"  served: {p}")
    if len(served) > 40:
        print(f"  ... +{len(served) - 40} more")
    if parse_build(cur) < parse_build(base):
        print(f"FAIL BUILD went backwards: {base} -> {cur} (non-monotonic)")
        return 1
    if served and parse_build(cur) <= parse_build(base):
        print(f"FAIL served bytes changed but BUILD not bumped "
              f"({base} -> {cur}); run: python3 tools/build_gate.py bump")
        return 1
    print("PASS BUILD monotonic" + (" (bumped for served change)" if served
          else " (no served change, no bump required)"))
    return 0

def cmd_bump(a):
    builds = current_builds()
    if len(set(builds.values())) != 1:
        print(f"FAIL BUILD disagreement, fix chain first: {builds}")
        return 1
    cur = builds[BUILD_FILES[0]]
    nxt = a.to or next_build(cur)
    if parse_build(nxt) <= parse_build(cur):
        print(f"FAIL refusing non-monotonic bump {cur} -> {nxt}")
        return 1
    edits = []  # (path, old_text, new_text)
    for f in BUILD_FILES:
        text = (REPO / f).read_text(encoding="utf-8")
        new = text.replace(f"const BUILD = '{cur}'", f"const BUILD = '{nxt}'")
        assert new != text and new.count(nxt) >= 1, f
        edits.append((f, text, new))
    if a.memories:
        # memories.js?v=N lives in src+index (../street/ in multiplayer);
        # vault.json?v=N lives in memories.js itself. Bump all in lockstep
        # or check.py's src<->multiplayer ?v= match fails.
        bumped = []
        for f, _old, new in edits:
            m = re.search(r"memories/memories\.js\?v=(\d+)", new)
            if not m:
                print(f"FAIL memories.js?v= not found in {f}")
                return 1
            bumped.append((f, _old, new.replace(
                f"memories/memories.js?v={m.group(1)}",
                f"memories/memories.js?v={int(m.group(1)) + 1}")))
        edits = bumped
        mem = "street/memories/memories.js"
        text = (REPO / mem).read_text(encoding="utf-8")
        m = re.search(r"vault\.json\?v=(\d+)", text)
        if not m:
            print(f"FAIL vault.json?v= not found in {mem}")
            return 1
        edits.append((mem, text, text.replace(
            f"vault.json?v={m.group(1)}", f"vault.json?v={int(m.group(1)) + 1}")))
    print(f"BUILD {cur} -> {nxt}" + (" (+memories/vault ?v=)" if a.memories else ""))
    for f, _old, _new in edits:
        print(f"  {'would edit' if a.dry_run else 'edit'} {f}")
    if not a.dry_run:
        for f, _old, new in edits:
            (REPO / f).write_text(new, encoding="utf-8")
    return 0

def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("show")
    c = sub.add_parser("check"); c.add_argument("--base", required=True,
        help="git ref of previous integrated tip, e.g. origin/claude/project-thread-rya4cf")
    b = sub.add_parser("bump")
    b.add_argument("--dry-run", action="store_true")
    b.add_argument("--to", help="explicit next BUILD (must be > current)")
    b.add_argument("--memories", action="store_true",
                   help="also bump memories.js?v= and vault.json?v=")
    a = ap.parse_args()
    try:
        return {"show": cmd_show, "check": cmd_check, "bump": cmd_bump}[a.cmd](a)
    except (ValueError, AssertionError) as e:
        print(f"FAIL {e}")
        return 1

if __name__ == "__main__":
    sys.exit(main())
