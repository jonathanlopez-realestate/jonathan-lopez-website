#!/usr/bin/env python3
"""Apply or refresh the simplified site menu approved by Jonathan on 12/29/2026.

The menu: Selling, Buying and Neighborhoods dropdowns (Neighborhoods grouped by city),
Blog, small About and Contact links, and a gold "Book a 15-Minute Call" button on desktop;
on phones a hamburger opens a full-screen menu with the same groups, the booking button
and tap-to-call 310.861.4572. Markup comes from this file; the neighborhood list and city
groups come from tools/neighborhoods_nav.json.

Usage:
  python3 tools/apply_simple_menu.py PAGE [PAGE ...]   convert named pages that still have an old menu
  python3 tools/apply_simple_menu.py --all [--check]   convert every public page that has an old nav menu, plus /net-sheet
  python3 tools/apply_simple_menu.py --refresh [--check]  rebuild the menu markup on every page that already has it
                                                       (used by tools/update_neighborhood_nav.py)

Never touched: pages with no nav menu (free-sellers-guide, thank-you pages, the hidden
door-knocker pages home-value-c/d/m/w) and /rules (kept exactly as approved separately).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BOOK = "https://calendly.com/jonathanlopezrealestate/15-minute-call"
CITY_ORDER = ["Woodland Hills", "Calabasas", "Encino"]
SKIP = {
    "rules.html",  # approved separately on 12/29/2026; keep intact
    "free-sellers-guide.html", "thank-you.html", "thank-you-contact.html",
    "home-value-c.html", "home-value-d.html", "home-value-m.html", "home-value-w.html",
}
ADD_MENU_WITHOUT_NAV = {"net-sheet/index.html"}  # calculator page has a header but no menu today

def load_cities():
    cfg = json.loads((ROOT / "tools" / "neighborhoods_nav.json").read_text())
    order = cfg.get("city_order", CITY_ORDER)
    groups = {c: [] for c in order}
    for n in cfg["neighborhoods"]:
        city = n.get("city")
        if city not in groups:
            raise SystemExit(f"{n['url']}: missing or unknown city {city!r}; use one of {order}")
        url = n["url"]
        if not url.startswith("/neighborhoods/") or url.endswith(".html"):
            raise SystemExit(f"unclean neighborhood URL: {url}")
        groups[city].append((n["label"], url[len("/neighborhoods/"):]))
    return [(c, groups[c]) for c in order if groups[c]]

CITIES = load_cities()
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

ASSETS = ('<link rel="stylesheet" href="/assets/simple-menu.css?v=20261229">\n'
          '<script defer src="/assets/simple-menu.js?v=20261229"></script>\n')

def header_kind(header_tag, name):
    if 'id="siteHead"' in header_tag:
        return "home"
    if name == "net-sheet/index.html":
        return "calc"
    if 'class="site-header"' in header_tag:
        return "blog"
    return "inner"

def add_class(header, cls):
    m = re.search(r'<header class="([^"]*)"', header)
    if not m:
        raise ValueError("header has no class attribute")
    if cls in m.group(1).split():
        return header
    return header[:m.start(1)] + m.group(1) + " " + cls + header[m.end(1):]

def apply_text(t, name):
    """Return the page with the simplified menu. Raises if the page cannot be converted."""
    if 'id="jlsm-menu"' in t:
        raise ValueError(f"{name} already has the simplified menu")
    h = re.search(r"<header\b[^>]*>", t)
    if not h:
        raise ValueError(f"{name}: no header")
    he = element_end(t, h.start(), "header")
    header = t[h.start():he]
    kind = header_kind(h.group(0), name)
    desk, mobile = navigation()
    n = re.search(r"<nav\b[^>]*>", header)
    if n:
        ne = element_end(header, n.start(), "nav")
        header = header[:n.start()] + desk + header[ne:]
    elif kind == "calc":
        phone = re.search(r'\s*<a class="header-phone"[^>]*>.*?</a>', header, re.S)
        if phone:
            header = header[:phone.start()] + header[phone.end():]
        close = header.rfind("</div>")
        header = header[:close].rstrip() + "\n      " + desk + "\n    " + header[close:]
    else:
        raise ValueError(f"{name}: no navigation")
    variant = {"home": "jlsm-home", "blog": "jlsm-blog", "calc": "jlsm-calc"}.get(kind, "jlsm-inner")
    header = add_class(header, variant)
    t = t[:h.start()] + header + "\n" + mobile + t[he:]
    old = t.find('<div class="menu" id="menu"')
    if old != -1:
        t = t[:old] + t[element_end(t, old, "div"):].lstrip("\n")
    if kind == "home" and "  /* ---------- Menu ---------- */" in t:
        a = t.index("  /* ---------- Menu ---------- */")
        b = t.index("  /* ---------- Scroll reveal ---------- */")
        t = t[:a] + "  /* Menu behavior is in /assets/simple-menu.js. */\n\n" + t[b:]
    if "simple-menu.css" not in t:
        if "</head>" in t:
            t = t.replace("</head>", ASSETS + "</head>", 1)
        else:
            # A few neighborhood pages have no closing </head>; load the assets before <body>.
            m = re.search(r"<body\b", t)
            if not m:
                raise ValueError(f"{name}: no </head> or <body> to attach menu assets")
            t = t[:m.start()] + ASSETS + t[m.start():]
    return t

def refresh_text(t, name):
    """Replace the simplified menu markup on a converted page with freshly generated markup."""
    desk, mobile = navigation()
    d = t.find('<nav class="jlsm jlsm-desk"')
    if d == -1:
        raise ValueError(f"{name}: simplified desktop menu not found")
    end = element_end(t, d, "nav")
    wrap = '<div class="jlsm-mobile-wrap">'
    if t.startswith(wrap, end):
        end = element_end(t, end, "div")
    t = t[:d] + desk + t[end:]
    m = t.find('<div class="jlsm jlsm-mobile" id="jlsm-menu"')
    if m == -1:
        raise ValueError(f"{name}: simplified mobile menu not found")
    t = t[:m] + mobile + t[element_end(t, m, "div"):]
    return t

def html_pages():
    for f in sorted(ROOT.rglob("*.html")):
        rel = f.relative_to(ROOT)
        if any(part.startswith(".") or part in ("node_modules", "mockup", "live") for part in rel.parts):
            continue
        yield rel.as_posix(), f

def has_old_menu(t):
    return ('id="nav-more-panel"' in t) or ('<div class="menu" id="menu"' in t)

def main():
    args = sys.argv[1:]
    check = "--check" in args
    args = [a for a in args if a != "--check"]
    expected = {slug for _, pages in CITIES for _, slug in pages}
    actual = {p.stem for p in (ROOT / "neighborhoods").glob("*.html") if p.stem != "index"}
    if expected != actual:
        raise SystemExit(f"Neighborhood list differs from repository: expected {sorted(expected)}, found {sorted(actual)}")
    changed = []
    if args == ["--refresh"]:
        for name, f in html_pages():
            t = f.read_text()
            if 'id="jlsm-menu"' not in t:
                continue
            new = refresh_text(t, name)
            if new != t:
                changed.append(name)
                if not check:
                    f.write_text(new)
    elif args == ["--all"]:
        for name, f in html_pages():
            if name in SKIP:
                continue
            t = f.read_text()
            if 'id="jlsm-menu"' in t:
                continue
            if not has_old_menu(t) and name not in ADD_MENU_WITHOUT_NAV:
                continue
            changed.append(name)
            if not check:
                f.write_text(apply_text(t, name))
            else:
                apply_text(t, name)
    elif args and not any(a.startswith("--") for a in args):
        for name in args:
            f = ROOT / name
            if not check:
                f.write_text(apply_text(f.read_text(), name))
            changed.append(name)
    else:
        raise SystemExit(__doc__)
    print(("would change: " if check else "changed: ") + str(len(changed)))
    for c in changed:
        print("  ", c)
    return 0

if __name__ == "__main__":
    sys.exit(main())
