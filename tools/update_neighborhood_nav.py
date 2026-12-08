#!/usr/bin/env python3
"""Keep the site menus in sync with tools/neighborhoods_nav.json.

Jonathan's rule (12/7/2026): the top menu bar stays uncluttered (Seller's Guide,
First-Time Buyers, Blog). Neighborhoods and each neighborhood page live inside the
hamburger dropdown / full-screen menu only.

Handles the three menu copies on the site:
  1. Inner-page hamburger dropdown  <div class="nav-more-panel" id="nav-more-panel">
     (about, contact, blog index, neighborhood pages, ...)
  2. Homepage-style full-screen menu <ul class="menu-list">  (index, ask, street-report)
  3. Blog-post header <header class="site-header"> ... <nav>  -> gets a hamburger
     dropdown (same nav-more markup + /assets/nav.js) holding the neighborhood links.

Idempotent: re-running replaces the previously generated block (marked with
<!-- nbhd-nav:start --> / <!-- nbhd-nav:end -->).

Usage:
  python3 tools/update_neighborhood_nav.py [REPO_ROOT] [--check]
  --check: report files that would change, exit 1 if any.
"""
import json, re, sys
from pathlib import Path

args = [a for a in sys.argv[1:] if not a.startswith('--')]
CHECK = '--check' in sys.argv
ROOT = Path(args[0] if args else Path(__file__).resolve().parent.parent).resolve()
CFG = json.loads((ROOT / 'tools' / 'neighborhoods_nav.json').read_text())
HUB = CFG['hub']
NB = CFG['neighborhoods']
for item in [HUB] + NB:
    u = item['url']
    assert u.startswith('/') and not u.endswith('.html') and u == u.lower(), f'unclean URL: {u}'

START, END = '<!-- nbhd-nav:start -->', '<!-- nbhd-nav:end -->'
BLOCK_RE = re.compile(re.escape(START) + r'.*?' + re.escape(END), re.S)

def dropdown_block():
    s = f'{START}<a class="nav-nbhd" href="{HUB["url"]}">{HUB["label"]}</a>'
    for n in NB:
        s += f'<a class="nav-nbhd-sub" href="{n["url"]}">{n["label"]}</a>'
    return s + END

def fullscreen_block(num):
    s = f'{START}<li><a href="{HUB["url"]}">{HUB["label"]} <small>{num:02d}</small></a></li>'
    for n in NB:
        s += f'<li class="menu-sub"><a href="{n["url"]}">{n["label"]}</a></li>'
    return s + END

BLOG_NAV_JS = '<script defer src="/assets/nav.js?v=20261031"></script>'

def blog_hamburger():
    return ('<div class="nav-more blog-nav-more"><button type="button" class="nav-more-btn" aria-expanded="false" '
            'aria-controls="nav-more-panel" aria-label="Open menu"><span class="menu-icon" aria-hidden="true"><i></i><i></i><i></i></span></button>'
            '<div class="nav-more-panel" id="nav-more-panel" hidden>' + dropdown_block() + '</div></div>')

def strip_blocks(t):
    return BLOCK_RE.sub('', t)

def update_dropdown_pages(t):
    """Inner pages: insert block before the Contact link inside nav-more-panel."""
    m = re.search(r'<div class="nav-more-panel" id="nav-more-panel"[^>]*>(.*?)</div>', t, re.S)
    if not m:
        return t, False
    inner = m.group(1)
    anchor = '<a href="/contact">Contact</a>'
    if anchor in inner:
        new_inner = inner.replace(anchor, dropdown_block() + anchor, 1)
    else:
        new_inner = inner + dropdown_block()
    return t[:m.start(1)] + new_inner + t[m.end(1):], True

def update_fullscreen(t):
    m = re.search(r'<ul class="menu-list">(.*?)</ul>', t, re.S)
    if not m:
        return t, False
    inner = m.group(1)
    # insert before the About item; number = count of numbered items before it + 1
    am = re.search(r'<li><a href="/about">', inner)
    pos = am.start() if am else len(inner)
    num = len(re.findall(r'<small>\d+</small>', inner[:pos])) + 1
    new_inner = inner[:pos] + fullscreen_block(num) + inner[pos:]
    # renumber About / Contact after the inserted block
    head, tail = new_inner[:pos + len(fullscreen_block(num))], new_inner[pos + len(fullscreen_block(num)):]
    counter = [num + 1]
    def renum(mm):
        v = f'<small>{counter[0]:02d}</small>'
        counter[0] += 1
        return v
    tail = re.sub(r'<small>\d+</small>', renum, tail)
    return t[:m.start(1)] + head + tail + t[m.end(1):], True

def update_blog(t):
    m = re.search(r'<header class="site-header">.*?</header>', t, re.S)
    if not m:
        return t, False
    hdr = m.group(0)
    if 'blog-nav-more' in hdr:
        # hamburger already added earlier: drop it and re-add with the current list
        hdr = re.sub(r'\n[ \t]*<div class="nav-more blog-nav-more">.*?</div></div>', '', hdr, count=1, flags=re.S)
    hdr = hdr.replace('</nav>', blog_hamburger() + '\n    </nav>', 1)
    t = t[:m.start()] + hdr + t[m.end():]
    if '/assets/nav.js' not in t:
        t = t.replace('</body>', BLOG_NAV_JS + '\n</body>', 1)
    return t, True

changed = []
report = {'dropdown': 0, 'fullscreen': 0, 'blog': 0, 'none': []}
for f in sorted(ROOT.rglob('*.html')):
    rel = f.relative_to(ROOT)
    if any(p.startswith('.') for p in rel.parts) or 'node_modules' in rel.parts:
        continue
    orig = f.read_text(encoding='utf-8')
    t = strip_blocks(orig)
    kinds = []
    if 'id="nav-more-panel"' in t and '<header class="site-header">' not in t:
        t, ok = update_dropdown_pages(t); kinds += ['dropdown'] if ok else []
    if '<ul class="menu-list">' in t:
        t, ok = update_fullscreen(t); kinds += ['fullscreen'] if ok else []
    if '<header class="site-header">' in t:
        t, ok = update_blog(t); kinds += ['blog'] if ok else []
    if not kinds:
        report['none'].append(str(rel)); continue
    for k in kinds:
        report[k] += 1
    if t != orig:
        changed.append(str(rel))
        if not CHECK:
            f.write_text(t, encoding='utf-8')

print(f"root: {ROOT}")
print(f"dropdown pages: {report['dropdown']} | full-screen menu pages: {report['fullscreen']} | blog-post headers: {report['blog']}")
print(f"pages without a site menu: {len(report['none'])} {report['none']}")
print(f"{'would change' if CHECK else 'changed'}: {len(changed)}")
for c in changed[:15]:
    print('  ', c)
if len(changed) > 15:
    print(f'   ... and {len(changed) - 15} more')
sys.exit(1 if CHECK and changed else 0)
