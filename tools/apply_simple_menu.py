#!/usr/bin/env python3
"""Apply the simplified navigation mockup to named HTML pages.

Usage: python3 tools/apply_simple_menu.py index.html neighborhoods/walnut-acres.html sellers-guide.html
Only the pages explicitly named on the command line are changed.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BOOK = "https://calendly.com/jonathanlopezrealestate/15-minute-call"
CITIES = [
    ("Woodland Hills", [
        ("Walnut Acres", "walnut-acres"),
        ("Kingswood", "kingswood"),
        ("Warner Center Condos", "warner-center-condos"),
        ("Corbin Palms", "corbin-palms"),
        ("South of Ventura Boulevard", "south-of-ventura-boulevard"),
        ("Girard Tract", "girard-tract"),
    ]),
    ("Calabasas", [
        ("Calabasas Park Estates", "calabasas-park-estates"),
        ("The Oaks of Calabasas", "the-oaks-of-calabasas"),
    ]),
    ("Encino", [
        ("Encino South of the Boulevard", "encino-south-of-the-boulevard"),
    ]),
]
GROUPS = [
    ("selling", "Selling", [
        ("Home Value", "/#valuation"),
        ("Seller Calculator", "/net-sheet"),
        ("Seller’s Guide", "/free-sellers-guide"),
        ("Market Update", "/woodland-hills-market-update"),
    ]),
    ("buying", "Buying", [
        ("First-Time Buyers", "/first-time-buyers"),
        ("Search Homes", "/search"),
    ]),
    ("neighborhoods", "Neighborhoods", []),
]
CHEV = '<span class="jlsm-chev" aria-hidden="true"></span>'

def link(label, url, cls="", extra=""):
    c = f' class="{cls}"' if cls else ""
    return f'<a{c} href="{url}"{extra}>{label}</a>'

def group(key, label, items, mode):
    ident = f"jlsm-{mode}-{key}"
    button = (f'<button class="jlsm-top" type="button" data-jlsm-toggle="{key}" '
              f'aria-expanded="false" aria-controls="{ident}"><span>{label}</span>{CHEV}</button>')
    if key == "neighborhoods":
        cities = ""
        for city, pages in CITIES:
            links = "".join(f"<li>{link(n, '/neighborhoods/' + slug)}</li>" for n, slug in pages)
            cities += (f'<div class="jlsm-city"><div class="jlsm-city-title" id="{ident}-{city.replace(" ", "-").lower()}">{city}</div>'
                       f'<ul aria-labelledby="{ident}-{city.replace(" ", "-").lower()}">{links}</ul></div>')
        content = (f'<div class="jlsm-cities">{cities}</div>'
                   + link('See all neighborhoods <span aria-hidden="true">→</span>', "/neighborhoods/", "jlsm-all"))
        panel = f'<div class="jlsm-panel jlsm-nbpanel" id="{ident}" hidden>{content}</div>'
    else:
        links = "".join(f"<li>{link(n, u)}</li>" for n, u in items)
        panel = f'<div class="jlsm-panel" id="{ident}" hidden><ul class="jlsm-sublist">{links}</ul></div>'
    return button + panel

def navigation():
    desktop = "".join(f'<div class="jlsm-group jlsm-group-{k}">{group(k,l,i,"desktop")}</div>' for k,l,i in GROUPS)
    desktop += link("Blog", "/blog/", "jlsm-top")
    desktop += '<span class="jlsm-divider" aria-hidden="true"></span>'
    desktop += link("About", "/about", "jlsm-top")
    desktop += link("Contact", "/contact", "jlsm-top")
    desktop += link("Book a 15-Minute Call", BOOK, "jlsm-book")
    desk = (f'<nav class="jlsm jlsm-desk" aria-label="Main navigation">{desktop}</nav>'
            '<div class="jlsm-mobile-wrap"><button class="jlsm-burger" type="button" aria-label="Open menu" '
            'aria-expanded="false" aria-controls="jlsm-menu"><span aria-hidden="true"></span></button></div>')
    items = "".join(f'<li class="jlsm-group-{k}">{group(k,l,i,"mobile")}</li>' for k,l,i in GROUPS)
    items += f'<li>{link("Blog", "/blog/", "jlsm-top")}</li>'
    phone = ('<a class="jlsm-phone" href="tel:3108614572">'
             '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">'
             '<path d="M6.5 3h3l1.5 4-2 1.5a12 12 0 0 0 6.5 6.5L17 13l4 1.5v3c0 1.4-1.1 2.5-2.5 2.5C9.5 20 4 14.5 4 5.5 4 4.1 5.1 3 6.5 3Z"/></svg>'
             'Call 310.861.4572</a>')
    mobile = f"""<div class="jlsm jlsm-mobile" id="jlsm-menu" role="dialog" aria-modal="true" aria-label="Menu" hidden>
<div class="jlsm-inner">
<div class="jlsm-head"><a class="jlsm-brand" href="/"><span class="jlsm-mono" aria-hidden="true">JL</span><span class="jlsm-brand-name"><span>Jonathan Lopez</span><span>Real Estate</span></span></a><button class="jlsm-close" type="button" aria-label="Close menu"><span aria-hidden="true"></span></button></div>
<nav class="jlsm-scroll" aria-label="Mobile navigation"><ul class="jlsm-list">{items}</ul>
<div class="jlsm-secondary"><a href="/about">About Jonathan</a><span aria-hidden="true"></span><a href="/contact">Contact</a></div></nav>
<div class="jlsm-bottom">{link("Book a 15-Minute Call", BOOK, "jlsm-book")}{phone}</div>
</div>
</div>"""
    return desk, mobile

def element_end(text, start, tag):
    pattern = re.compile(r"<" + tag + r"\b[^>]*>|</" + tag + r"\s*>", re.I)
    depth = 0
    for m in pattern.finditer(text, start):
        if m.group(0).startswith("</"):
            depth -= 1
            if depth == 0:
                return m.end()
        else:
            depth += 1
    raise ValueError(f"Unclosed {tag}")

def apply(name):
    p = ROOT / name
    t = p.read_text()
    if 'id="jlsm-menu"' in t:
        raise SystemExit(f"{name} already has the simplified menu")
    h = re.search(r"<header\b[^>]*>", t)
    if not h:
        raise SystemExit(f"{name}: no header")
    he = element_end(t, h.start(), "header")
    header = t[h.start():he]
    n = re.search(r"<nav\b[^>]*>", header)
    if not n:
        raise SystemExit(f"{name}: no navigation")
    ne = element_end(header, n.start(), "nav")
    desk, mobile = navigation()
    header = header[:n.start()] + desk + header[ne:]
    home = 'id="siteHead"' in h.group(0)
    variant = "jlsm-home" if home else "jlsm-inner"
    header = re.sub(r'<header class="([^"]*)"', lambda m: f'<header class="{m.group(1)} {variant}"', header, count=1)
    t = t[:h.start()] + header + "\n" + mobile + t[he:]
    old = t.find('<div class="menu" id="menu"')
    if old != -1:
        t = t[:old] + t[element_end(t, old, "div"):].lstrip("\n")
    if home:
        a = t.index("  /* ---------- Menu ---------- */")
        b = t.index("  /* ---------- Scroll reveal ---------- */")
        t = t[:a] + "  /* Menu behavior is in /assets/simple-menu.js. */\n\n" + t[b:]
    t = t.replace("</head>", '<link rel="stylesheet" href="/assets/simple-menu.css?v=20261229">\n<script defer src="/assets/simple-menu.js?v=20261229"></script>\n</head>', 1)
    p.write_text(t)

if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    expected = {slug for _, pages in CITIES for _, slug in pages}
    actual = {p.stem for p in (ROOT / "neighborhoods").glob("*.html") if p.stem != "index"}
    if expected != actual:
        raise SystemExit(f"Neighborhood list differs from repository: expected {sorted(expected)}, found {sorted(actual)}")
    for filename in sys.argv[1:]:
        apply(filename)
