#!/usr/bin/env python3
"""Apply the canonical Propeller head assets, navigation, and footer.

The migration is deliberately idempotent and does not modify protected page
content between the primary navigation and footer.
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
EXCLUDED_PARTS = {"mockups", "analytics-dashboard", "content", "docs", "reports", "node_modules", ".git"}
STATIC_REDIRECT_RE = re.compile(
    r'<meta\s+http-equiv=["\']refresh["\']\s+content=["\']0;\s*url=/[^"\']+["\']',
    re.IGNORECASE,
)
ANALYTICS_LOADER_RE = re.compile(
    r"\s*<script\b[^>]+src=[\"']/assets/js/analytics-loader\.js[^\"']*[\"'][^>]*>\s*</script>\s*",
    re.IGNORECASE,
)
# Primary navigation destinations inherit the current homepage visual system.
# Match routes, not generated body classes, so regeneration cannot drop styling.
NAVIGATION_PAGES = frozenset({
    "picks/index.html", "results/index.html", "track-record/index.html",
    "how-it-works/index.html", "guides/index.html", "tools/index.html",
    "analyzer/index.html", "analyzer/nfl/index.html", "analyzer/nba/index.html",
    "fantasy/methodology/index.html",
})
# Paid-ad landing pages keep the shared shell but get their own dark visual
# layer last, after site-system.css and the compatibility layer.
LANDING_PAGES = frozenset({
    "lp/entry-check/index.html", "lp/tonights-board/index.html",
    "lp/ledger/index.html",
})
CONVERSION_TRACKED_PAGES = frozenset({
    "pricing/index.html", "results/index.html", "track-record/index.html",
    "how-it-works/index.html", "picks/index.html",
})
ATTRIBUTION_HEAD_PAGES = NAVIGATION_PAGES | LANDING_PAGES | frozenset({
    "index.html", "pricing/index.html",
})
LANDING_STYLES = '<link rel="stylesheet" href="/assets/css/landing-ads.css?v=20261127">\n  '
SIGNUP_ATTRIBUTION_SCRIPT = '<script src="/assets/js/signup-attribution.js?v=20261124" defer></script>\n  '
SIGNUP_ATTRIBUTION_RE = re.compile(
    r"\s*<script\b[^>]+src=[\"']/assets/js/signup-attribution\.js[^\"']*[\"'][^>]*>\s*</script>\s*",
    re.IGNORECASE,
)
ANALYTICS_EVENTS_SCRIPT = '  <script src="/assets/js/analytics-events.js?v=20260817" defer></script>\n'
ANALYTICS_EVENTS_RE = re.compile(
    r"\s*<script\b[^>]+src=[\"']/assets/js/analytics-events\.js[^\"']*[\"'][^>]*>\s*</script>\s*",
    re.IGNORECASE,
)
LEGACY_ANALYTICS_ID = "G-NLXM4C2G7D"
ANALYTICS_LOADER = '  <script src="/assets/js/analytics-loader.js?v=20260915"></script>\n'
LEGACY_ANALYTICS_CONFIG_RE = re.compile(
    r"\s*gtag\(\s*(['\"])config\1\s*,\s*(['\"])G-NLXM4C2G7D\2\s*(?:,\s*\{.*?\})?\s*\)\s*;?",
    re.IGNORECASE | re.DOTALL,
)

HEAD_BLOCK = """  <!-- PP_SITE_HEAD_START -->
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="alternate icon" href="/favicon.ico">
  <link rel="icon" href="/favicon-32x32.png" sizes="32x32" type="image/png">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <meta name="theme-color" content="#f2efe8">
  <link rel="stylesheet" href="/assets/css/site-system.css?v=20260712">
  {compat}{page_styles}<​!-- PP_SITE_HEAD_END -->""".replace("<​!", "<!")

NAV = """<!-- PP_SITE_NAV_START -->
<nav class="pp-site-nav" aria-label="Primary navigation">
  <div class="pp-site-nav__inner">
    <a class="pp-brand" href="https://propellerpicks.com/" aria-label="Propeller Picks home">
      <span class="pp-brand__mark" aria-hidden="true"><i></i><i></i><i></i></span>
      <span>Propeller</span>
    </a>
    <button class="pp-site-nav__menu" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="ppSiteNavLinks">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="20" y2="17"></line></svg>
    </button>
    <div class="pp-site-nav__links" id="ppSiteNavLinks">
      <a href="https://propellerpicks.com/picks/" data-section="picks">Picks</a>
      <a href="https://propellerpicks.com/results/" data-section="results">Results</a>
      <a href="https://propellerpicks.com/track-record/" data-section="track-record">Track Record</a>
      <a href="https://propellerpicks.com/how-it-works/" data-section="how-it-works">Method</a>
      <a href="https://propellerpicks.com/guides/" data-section="guides">Guides</a>
      <a href="https://propellerpicks.com/tools/" data-section="tools">Tools</a>
      <a href="https://propellerpicks.com/analyzer/" data-section="analyzer">Analyzer</a>
      <a href="https://app.propellerpicks.com/app/props" rel="noopener" data-analytics-event="web_app_click" data-cta-id="site-nav-free-board" data-cta-surface="site_nav" data-cta-destination="web_app">Free Board</a>
      <a class="pp-site-nav__cta" href="https://propellerpicks.com/pricing/" data-analytics-event="pricing_click" data-cta-id="site-nav-pricing" data-cta-surface="site_nav" data-cta-destination="pricing">See pricing</a>
    </div>
  </div>
</nav>
<!-- PP_SITE_NAV_END -->"""

LANDING_NAV = """<!-- PP_SITE_NAV_START -->
<nav class="pp-site-nav" aria-label="Propeller Picks">
  <div class="pp-site-nav__inner">
    <span class="pp-brand" aria-label="Propeller Picks">
      <span class="pp-brand__mark" aria-hidden="true"><i></i><i></i><i></i></span>
      <span>Propeller</span>
    </span>
  </div>
</nav>
<!-- PP_SITE_NAV_END -->"""

FOOTER = """<!-- PP_SITE_FOOTER_START -->
<footer class="pp-site-footer">
  <div class="pp-site-footer__inner">
    <div class="pp-site-footer__grid">
      <div class="pp-site-footer__brand">
        <a class="pp-brand" href="https://propellerpicks.com/" aria-label="Propeller Picks home">
          <span class="pp-brand__mark" aria-hidden="true"><i></i><i></i><i></i></span>
          <span>Propeller</span>
        </a>
        <p class="pp-site-footer__copy">AI-powered player prop research with inspectable signals, practical tools, and a documented historical archive.</p>
      </div>
      <div class="pp-site-footer__column">
        <h2>Research</h2>
        <a href="https://propellerpicks.com/picks/">Picks</a>
        <a href="https://propellerpicks.com/analyzer/">Analyzer</a>
        <a href="https://propellerpicks.com/tools/">Tools</a>
        <a href="https://propellerpicks.com/guides/">Guides</a>
      </div>
      <div class="pp-site-footer__column">
        <h2>Proof</h2>
        <a href="https://propellerpicks.com/results/">Results</a>
        <a href="https://propellerpicks.com/track-record/">Track Record</a>
        <a href="https://propellerpicks.com/how-it-works/">Method</a>
        <a href="https://propellerpicks.com/help/">Help</a>
        <a href="https://propellerpicks.com/blog/">Blog</a>
      </div>
      <div class="pp-site-footer__column">
        <h2>Company</h2>
        <a href="https://propellerpicks.com/about/">About</a>
        <a href="https://propellerpicks.com/editorial-policy/">Editorial Policy</a>
        <a href="https://propellerpicks.com/privacy/">Privacy</a>
        <a href="https://propellerpicks.com/pricing/">Pricing</a>
        <a href="https://propellerpicks.com/delete-account/">Delete Account</a>
        <a href="https://propellerpicks.com/terms/">Terms</a>
        <a href="mailto:support@propellerpicks.com">Support</a>
        <a href="https://x.com/propellerpicks" target="_blank" rel="noopener noreferrer">Twitter / X</a>
      </div>
    </div>
    <p class="pp-site-footer__legal">Propeller is a research and analysis tool. We do not accept wagers or operate as a sportsbook. All analysis is for informational purposes only and does not constitute gambling advice. Must be 18+. If gambling is a problem, call <a href="tel:18004262537">1-800-GAMBLER</a>. Past performance does not guarantee future results.<br>© 2026 Propeller Picks.</p>
  </div>
</footer>
<!-- PP_SITE_FOOTER_END -->"""

LANDING_FOOTER = """<!-- PP_SITE_FOOTER_START -->
<footer class="pp-site-footer">
  <div class="pp-site-footer__inner">
    <nav class="pp-site-footer__links" aria-label="Legal">
      <a href="https://propellerpicks.com/privacy/">Privacy</a>
      <a href="https://propellerpicks.com/terms/">Terms</a>
      <a href="https://propellerpicks.com/delete-account/">Delete Account</a>
    </nav>
    <p class="pp-site-footer__legal">Propeller is a research and analysis tool. We do not accept wagers or operate as a sportsbook. All analysis is for informational purposes only and does not constitute gambling advice. Must be 18+. If gambling is a problem, call <a href="tel:18004262537">1-800-GAMBLER</a>. Past performance does not guarantee future results.<br>© 2026 Propeller Picks.</p>
  </div>
</footer>
<!-- PP_SITE_FOOTER_END -->"""

NAV_RE = re.compile(r"<nav\b[^>]*>.*?</nav>", re.IGNORECASE | re.DOTALL)
FOOTER_RE = re.compile(r"<footer\b[^>]*>.*?</footer>", re.IGNORECASE | re.DOTALL)
BODY_RE = re.compile(r"<body\b([^>]*)>", re.IGNORECASE)


def production_files(include_home: bool) -> list[Path]:
    files = []
    for path in ROOT.rglob("*.html"):
        if any(part in EXCLUDED_PARTS for part in path.relative_to(ROOT).parts):
            continue
        if not include_home and path == ROOT / "index.html":
            continue
        html = path.read_text(encoding="utf-8")
        if '<meta name="robots" content="noindex,follow">' in html and STATIC_REDIRECT_RE.search(html):
            continue
        files.append(path)
    return sorted(files)


def remove_managed_head(html: str) -> str:
    html = re.sub(
        r"\s*<!-- PP_SITE_HEAD_START -->.*?<!-- PP_SITE_HEAD_END -->\s*",
        "\n",
        html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    html = re.sub(
        r"\s*<noscript>\s*<link\b[^>]+(?:fonts\.googleapis\.com|fonts\.gstatic\.com|api\.fontshare\.com)[^>]*>\s*</noscript>\s*",
        "\n",
        html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    html = re.sub(
        r"\s*<link\b[^>]+(?:fonts\.googleapis\.com|fonts\.gstatic\.com|api\.fontshare\.com)[^>]*>\s*",
        "\n",
        html,
        flags=re.IGNORECASE,
    )
    head_end = re.search(r"</head>", html, flags=re.IGNORECASE)
    if head_end:
        head = html[: head_end.start()]
        tail = html[head_end.start() :]
        kept = []
        for line in head.splitlines(keepends=True):
            lowered = line.lower()
            is_icon = "<link" in lowered and "rel=" in lowered and "icon" in lowered
            is_orphaned_data_icon = "</svg>\">" in lowered or "</svg>'>" in lowered
            if is_icon or is_orphaned_data_icon:
                continue
            kept.append(line)
        html = "".join(kept) + tail
    return html


def family_class(path: Path, home: bool) -> str | None:
    if home:
        return None
    relative = path.relative_to(ROOT)
    if len(relative.parts) >= 4 and relative.parts[0] == "analyzer":
        return "pp-family-player"
    if relative.parts[0] == "blog":
        return "pp-family-blog"
    if relative.parts[0] == "help":
        return "pp-family-help"
    return "pp-family-core"


def add_body_class(html: str, home: bool, family: str | None) -> str:
    def replace(match: re.Match[str]) -> str:
        attrs = match.group(1)
        class_match = re.search(r"\bclass=([\"'])(.*?)\1", attrs, flags=re.IGNORECASE | re.DOTALL)
        wanted = ["pp-site-system"] + (["pp-home"] if home else []) + ([family] if family else [])
        if class_match:
            classes = class_match.group(2).split()
            for name in wanted:
                if name not in classes:
                    classes.append(name)
            updated = " ".join(classes)
            attrs = attrs[: class_match.start(2)] + updated + attrs[class_match.end(2) :]
        else:
            attrs += f' class="{" ".join(wanted)}"'
        return f"<body{attrs}>"

    return BODY_RE.sub(replace, html, count=1)


def replace_primary_nav(html: str, landing: bool = False) -> str:
    nav_markup = LANDING_NAV if landing else NAV
    managed = re.search(
        r"<!-- PP_SITE_NAV_START -->.*?<!-- PP_SITE_NAV_END -->",
        html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if managed:
        return html[: managed.start()] + nav_markup + html[managed.end() :]
    for match in NAV_RE.finditer(html):
        opening = html[match.start() : html.find(">", match.start()) + 1].lower()
        if "breadcrumb" in opening:
            continue
        return html[: match.start()] + nav_markup + html[match.end() :]
    body = BODY_RE.search(html)
    if not body:
        raise ValueError("No <body> tag")
    return html[: body.end()] + "\n" + nav_markup + html[body.end() :]


def replace_footer(html: str, landing: bool = False) -> str:
    footer_markup = LANDING_FOOTER if landing else FOOTER
    managed = re.search(
        r"<!-- PP_SITE_FOOTER_START -->.*?<!-- PP_SITE_FOOTER_END -->",
        html,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if managed:
        return html[: managed.start()] + footer_markup + html[managed.end() :]
    match = FOOTER_RE.search(html)
    if match:
        return html[: match.start()] + footer_markup + html[match.end() :]
    closing = re.search(r"</body>", html, flags=re.IGNORECASE)
    if not closing:
        raise ValueError("No </body> tag")
    return html[: closing.start()] + footer_markup + "\n" + html[closing.start() :]


def ensure_script(html: str, include_events: bool = False) -> str:
    html = re.sub(
        r"\s*<script\b[^>]+src=[\"']/assets/js/site-nav\.js[^\"']*[\"'][^>]*>\s*</script>\s*",
        "\n",
        html,
        flags=re.IGNORECASE,
    )
    if include_events:
        html = ANALYTICS_EVENTS_RE.sub("\n", html)
    closing = re.search(r"</body>", html, flags=re.IGNORECASE)
    if not closing:
        raise ValueError("No </body> tag")
    scripts = (ANALYTICS_EVENTS_SCRIPT if include_events else "") + '  <script src="/assets/js/site-nav.js?v=20260712" defer></script>\n'
    return html[: closing.start()] + scripts + html[closing.start() :]


def ensure_analytics_loader(html: str) -> str:
    """Place one shared loader on every production page.

    Legacy remote sources remain valid and are reused by the loader, but the
    shared Google tag owns the sole ``config`` command for a page.
    """
    html = ANALYTICS_LOADER_RE.sub("\n", html)
    scripts = re.finditer(r"<script\b[^>]*>.*?</script\s*>", html, re.IGNORECASE | re.DOTALL)
    for match in scripts:
        if LEGACY_ANALYTICS_ID in match.group(0):
            return html[: match.start()] + ANALYTICS_LOADER + html[match.start() :]
    # Optimizer calls may retain the managed head; shell calls remove it first.
    # Both paths must place analytics before that block for a stable composition.
    closing = re.search(r"[ \t]*<!-- PP_SITE_HEAD_START -->|</head>", html, flags=re.IGNORECASE)
    if not closing:
        raise ValueError("No </head> tag")
    tail = html[closing.start() :]
    if "PP_SITE_HEAD_START" in closing.group(0):
        tail = "  <!-- PP_SITE_HEAD_START -->" + html[closing.end() :]
    return html[: closing.start()] + ANALYTICS_LOADER + tail


def remove_legacy_analytics_config(html: str) -> str:
    """Remove legacy page configs; the shared Google tag config is canonical."""
    return LEGACY_ANALYTICS_CONFIG_RE.sub("", html)


def migrate_html(original: str, path: Path, home: bool) -> str:
    rel = path.relative_to(ROOT).as_posix()
    navigation_page = rel in NAVIGATION_PAGES
    landing_page = rel in LANDING_PAGES
    html = remove_managed_head(original)
    if rel in ATTRIBUTION_HEAD_PAGES:
        html = SIGNUP_ATTRIBUTION_RE.sub("\n", html)
    if navigation_page:
        html = re.sub(
            r'<meta\s+name=["\']color-scheme["\'][^>]*>',
            '<meta name="color-scheme" content="dark">', html, flags=re.IGNORECASE,
        )
        html = re.sub(
            r'\s*<link\b[^>]+href=["\']/assets/css/(?:site-white-overrides|site-compat|navigation-pages)\.css[^"\']*["\'][^>]*>\s*',
            "\n", html, flags=re.IGNORECASE,
        )
    html = remove_legacy_analytics_config(html)
    html = ensure_analytics_loader(html)
    compat = "" if navigation_page or home or "pp-pricing" in original or "pp-daily-archive" in original or "pp-lookup" in original else '<link rel="stylesheet" href="/assets/css/site-compat.css?v=20260712">\n  '
    page_styles = ""
    if rel == "fantasy/methodology/index.html":
        page_styles += (
            '<link rel="stylesheet" href="/assets/css/fantasy.css?v=20260717">\n  '
            '<link rel="stylesheet" href="/assets/css/fantasy-methodology.css?v=20261008">\n  '
        )
    if "pp-wave-a-page" in original:
        page_styles = (
            '<link rel="stylesheet" href="/assets/css/home-ai.css?v=20260815">\n  '
            '<link rel="stylesheet" href="/assets/css/wave-a-companion-pages.css?v=20260817c">\n  '
        )
    if navigation_page:
        page_styles += '<link rel="stylesheet" href="/assets/css/navigation-pages.css?v=20260918">\n  '
    if rel == "analyzer/index.html":
        page_styles += (
            '<link rel="stylesheet" href="/assets/css/analyzer-desk.css?v=20261118a">\n  '
            '<link rel="stylesheet" href="/assets/css/analyzer-desk-evidence.css?v=20261116b">\n  '
        )
    if landing_page:
        page_styles += LANDING_STYLES
    if rel in ATTRIBUTION_HEAD_PAGES:
        page_styles += SIGNUP_ATTRIBUTION_SCRIPT
    block = HEAD_BLOCK.format(compat=compat, page_styles=page_styles)
    # These pages declare a fully dark surface; retain it during maintenance.
    if home or navigation_page or landing_page or "pp-compare-lines" in original or "pp-ai-source-audit" in original or "pp-research-log" in original or "pp-pricing" in original or "pp-daily-archive" in original:
        html = re.sub(r'<meta\s+name=["\']theme-color["\'][^>]*>\s*', "", html, flags=re.IGNORECASE)
        block = block.replace('content="#f2efe8"', 'content="#031a2c"')
    html = re.sub(r"</head>", block + "\n</head>", html, count=1, flags=re.IGNORECASE)
    html = add_body_class(html, home, family_class(path, home))
    if navigation_page:
        html = add_body_class(html, False, "pp-nav-page")
        html = add_body_class(html, False, "pp-nav-" + path.parent.name)
    html = replace_primary_nav(html, landing=landing_page)
    html = replace_footer(html, landing=landing_page)
    html = ensure_script(html, include_events=(rel in CONVERSION_TRACKED_PAGES))
    return html


def migrate(path: Path, home: bool) -> bool:
    original = path.read_text(encoding="utf-8")
    html = migrate_html(original, path, home)
    if html != original:
        path.write_text(html, encoding="utf-8")
        return True
    return False


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--include-home", action="store_true")
    parser.add_argument("--check", action="store_true", help="Fail if migration would change files")
    args = parser.parse_args()

    changed = []
    for path in production_files(args.include_home):
        before = path.read_text(encoding="utf-8") if args.check else None
        did_change = migrate(path, path == ROOT / "index.html")
        if did_change:
            changed.append(path)
            if args.check and before is not None:
                path.write_text(before, encoding="utf-8")

    print(f"checked={len(production_files(args.include_home))} changed={len(changed)}")
    if args.check and changed:
        for path in changed[:20]:
            print(path.relative_to(ROOT))
        raise SystemExit(1)


if __name__ == "__main__":
    main()
