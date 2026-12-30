#!/usr/bin/env python3
"""Keep the simplified site menu in sync with tools/neighborhoods_nav.json.

RETIRED OLD BEHAVIOR (before 12/29/2026): this script used to write the old numbered
menu (inner-page hamburger dropdown, homepage-style full-screen menu, blog-post
hamburger). Jonathan approved a simplified grouped menu on 12/29/2026 ("looks good to
me"), so that old nav generation is gone. The menu markup now lives in
tools/apply_simple_menu.py, which reads the neighborhood list and city groups from
tools/neighborhoods_nav.json.

When a new neighborhood page is published:
  1. Add it to tools/neighborhoods_nav.json with its label, clean extensionless url,
     and city ("Woodland Hills", "Calabasas", or "Encino").
  2. Run: python3 tools/update_neighborhood_nav.py .
     This rebuilds the menu on every page that has the simplified menu, placing the
     new page in its city group. Pages without a menu (free-sellers-guide, thank-you
     pages, the hidden door-knocker pages) and /rules are left alone.
  If the new page was copied from an existing neighborhood page it already has the
  simplified menu. If a page still has an old menu, run
  python3 tools/apply_simple_menu.py --all first.

Usage:
  python3 tools/update_neighborhood_nav.py [REPO_ROOT] [--check]
  --check: report files that would change, exit 1 if any.
"""
import json
import subprocess
import sys
from pathlib import Path

args = [a for a in sys.argv[1:] if not a.startswith('--')]
CHECK = '--check' in sys.argv
ROOT = Path(args[0] if args else Path(__file__).resolve().parent.parent).resolve()

cfg = json.loads((ROOT / 'tools' / 'neighborhoods_nav.json').read_text())
missing = [n['url'] for n in cfg['neighborhoods'] if not n.get('city')]
if missing:
    raise SystemExit(f"Add a city (Woodland Hills, Calabasas, or Encino) for: {missing}")

listed = {n['url'].rsplit('/', 1)[1] for n in cfg['neighborhoods']}
published = {p.stem for p in (ROOT / 'neighborhoods').glob('*.html') if p.stem != 'index'}
if listed != published:
    raise SystemExit(f"neighborhoods_nav.json does not match neighborhoods/: only in json {sorted(listed - published)}, only on disk {sorted(published - listed)}")

old = []
for f in sorted(ROOT.rglob('*.html')):
    rel = f.relative_to(ROOT)
    if any(part.startswith('.') or part in ('node_modules', 'mockup', 'live') for part in rel.parts):
        continue
    t = f.read_text(encoding='utf-8')
    if 'id="jlsm-menu"' not in t and ('id="nav-more-panel"' in t or '<div class="menu" id="menu"' in t) and rel.as_posix() != 'rules.html':
        old.append(rel.as_posix())
if old:
    print(f"note: {len(old)} page(s) still have an old menu and were not changed; run tools/apply_simple_menu.py --all: {old[:5]}")

cmd = [sys.executable, str(ROOT / 'tools' / 'apply_simple_menu.py'), '--refresh'] + (['--check'] if CHECK else [])
res = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
sys.stdout.write(res.stdout)
sys.stderr.write(res.stderr)
if res.returncode:
    sys.exit(res.returncode)
sys.exit(1 if CHECK and 'would change: 0' not in res.stdout else 0)
