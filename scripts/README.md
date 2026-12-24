# Site maintenance scripts

## Monthly AEO measurement

Create the 300-row monthly matrix from the frozen 20-question contract:

```bash
python3 scripts/create_aeo_baseline.py --date YYYY-MM-DD \
  --output docs/seo/aeo-snapshot-YYYY-MM-DD.csv
```

The active contract must exactly match its immutable versioned copy in `docs/seo/aeo-contracts/`; generation fails if a version was edited in place or was not archived.

After the five answer-engine runs are recorded, validate the matrix and build the deterministic scorecard:

```bash
python3 scripts/summarize_aeo_snapshot.py \
  docs/seo/aeo-snapshot-YYYY-MM-DD.csv \
  --output docs/seo/aeo-snapshot-YYYY-MM-DD.md
```

Use `--check` on the summarizer to fail when a committed rollup is stale. The full field definitions, source taxonomy, and manual-run rules live in `docs/seo/aeo-citation-tracker.md`.

Browser-run observations can be normalized into the matrix with:

```bash
python3 scripts/import_aeo_observations.py \
  docs/seo/aeo-snapshot-YYYY-MM-DD.csv < observations.json
```

The importer compares explicit captured Propeller claims with `data/product-facts.json`: contradictions are `inaccurate`, supported ledger facts can be `accurate`, and claims without a resolvable ledger fact remain `unverifiable`. It preserves nonfinal statuses for authentication, rate-limit, and domain-only citation failures and never fills blocked rows with assumed results. Completeness is the default publication gate; retry blocked observations until all 300 rows are complete. Use `--draft` only for a prominently marked, non-comparable working report.

These keep the SEO-critical state of the site fresh. The daily content
pipeline should run them in this order after it regenerates pages:

```bash
python3 scripts/update_prospective_record.py # append current preview rows, settle exact matches
python3 scripts/update_picks_freshness.py     # date-stamp the /picks/ "today" pages
python3 scripts/render_picks_snapshot.py      # write the dated static rows into /picks/ pages
python3 scripts/refresh_player_cards.py       # replace stale player modules with current/empty states
python3 scripts/apply_analyzer_indexing.py    # re-select top analyzer players to index
python3 scripts/inject_popular_players.py     # refresh player link sections
python3 scripts/generate_help_pages.py        # rebuild answer-first help pages
python3 scripts/generate_comparison_pages.py  # rebuild reviewed comparison pages
python3 scripts/generate_sport_answer_modules.py # rebuild sport-specific answer modules
python3 scripts/generate_platform_answer_modules.py # rebuild platform-specific answer modules
python3 scripts/apply_site_shell.py --include-home
python3 scripts/normalize_entity_metadata.py  # keep one formal entity name
python3 scripts/normalize_alias_metadata.py   # align alias metadata to canonicals
python3 scripts/normalize_analyzer_archive_language.py
python3 scripts/normalize_sport_hub_links.py  # player breadcrumbs point at sport hubs
python3 scripts/normalize_access_language.py
python3 scripts/set_archive_indexing.py       # noindex legacy performance reports
python3 scripts/sync_faq_schema.py            # visible FAQ copy is canonical
python3 scripts/refresh_performance_snapshot.py
python3 scripts/generate_sitemap.py           # content-aware lastmod values
```

All scripts are idempotent and safe to run repeatedly.

- **update_picks_freshness.py** — stamps today's date into title/H1/og/JSON-LD
  `dateModified` and the hero date label of every `/picks/*` page. The pages
  are indexed for "… today" queries; Google demotes them when they look stale.
- **render_picks_snapshot.py** — writes the public preview rows into the
  `/picks/` pages as a dated, marker-delimited HTML table, so readers that do
  not run JavaScript (AI crawlers, a search engine's first pass) see the rows.
  `assets/js/picks-snapshot.js` hides the snapshot in the browser once live
  rows load, or at once when its slate date is not today. Feed failures never
  fail the run and never carry an older slate forward.
- **update_prospective_record.py** — appends deterministic public-preview captures
  to the forward ledger and settles only exact, unambiguous public-result matches.
  It does not claim event-start ordering because the source API lacks event time.
- **refresh_player_cards.py** — replaces legacy player-page “today” blocks with
  a current dated card or an honest unavailable state before indexing runs.
- **apply_analyzer_indexing.py** — flips `noindex` → `index` on the top 50
  analyzer player pages per sport (minimum 100 graded picks), reverts pages
  that drop out, and writes the list to `scripts/analyzer_indexed.txt`.
  **Must run after the analyzer generator**, which emits `noindex` on every page.
- **inject_popular_players.py** — maintains the "Popular Player Analysis"
  link blocks on `/analyzer/` and the sport picks pages (crawl paths to the
  indexed player pages). Marker-delimited; replaces its own block on re-run.
- **apply_site_shell.py** — applies the shared light visual system, favicon,
  navigation, footer, Help link, and Editorial Policy link to generated pages.
- **normalize_entity_metadata.py** — normalizes formal Organization, WebSite,
  publisher, author, application, and Open Graph names to `Propeller Picks`.
- **normalize_alias_metadata.py** — keeps the five legacy sport-page Open Graph,
  WebPage, and breadcrumb URLs aligned with their `/picks/{sport}/` canonicals.
- **normalize_analyzer_archive_language.py** — labels player-page rates as
  historical outcome summaries over graded analysis rows and adds the same
  repeat/retrospective-data limitation used by the canonical Results page.
- **normalize_sport_hub_links.py** — points the player-page breadcrumb (visible
  nav and `BreadcrumbList` JSON-LD) at `/analyzer/<sport>/` for sports whose
  hub page exists, and leaves filtered `/analyzer/?sport=` links elsewhere.
- **normalize_coverage_claims.py** — limits coverage wording to listed or
  currently available props and keeps confidence language distinct from a
  calibrated win-probability claim.
- **normalize_strategy_claims.py** — removes audited certainty, profitability,
  stale payout, and unsupported advantage claims from platform strategy guides.
- **normalize_access_language.py** — removes stale hard-coded free/premium
  limits from generated pages and replaces removed free-tier promises with trial terms.
- **check_product_fact_consistency.py** — verifies the canonical product fact
  ledger against public sports, access, confidence, platform, and agent-count
  claims across visible and machine-readable surfaces.
- **generate_player_search_index.py** — rebuilds `data/player-search.json`, the
  homepage player lookup index, from the analyzer player page titles.
  `--check` fails when the committed index is out of date.
- **build_homepage_from_mockup.py** — promotes `mockups/home-lookup.html` into
  `index.html` and `assets/css/home-lookup.css`.
- **set_archive_indexing.py** — keeps legacy monthly performance reports and
  design mockups `noindex` until the prospective publication ledger has enough
  settled data for defensible reporting.
- **sync_faq_schema.py** and **check_schema_parity.py** — copy visible FAQ copy
  into FAQPage JSON-LD and fail when structured answers drift from the page.
- **refresh_performance_snapshot.py** — reconciles raw historical rows with the
  collapsed public ledger, writes a dated JSON snapshot, and renders static HTML
  fallbacks for the homepage, Results, and Track Record pages.
- **generate_comparison_pages.py** — rebuilds the editorially reviewed
  comparison details from `data/comparison-pages.json` and keeps the generated
  cards, ItemList schema on `/compare/`, and comparison links in `llms.txt`
  synchronized with the same source data.
- **generate_sport_answer_modules.py** — adds concise, sport-specific analyzer
  answers to evidence-qualified existing `/picks/{sport}/` canonicals. It reads
  `data/sport-answer-modules.json`, never creates a new URL, preserves the
  shared `/analyzer/` product-intent owner, and includes an honest no-slate
  state for offseason or unavailable boards.
- **generate_platform_answer_modules.py** — consolidates duplicated platform
  guidance into one evidence-backed answer module on each existing PrizePicks,
  Underdog Fantasy, and DraftKings Pick6 canonical. It reads the shared intent
  map, preserves calculator/guide/analyzer ownership, cites current first-party
  terminology, and never implies that Propeller mirrors a platform-native feed.
- **generate_sitemap.py** — includes every indexable self-canonical page and
  preserves `lastmod` when the page-specific semantic fingerprint is unchanged.
  Shared shell changes do not falsely refresh the entire site. Use `--check`
  in CI; use `--reseed` only when intentionally rebuilding the manifest against
  `HEAD`. Never hand-edit `sitemap.xml` or the fingerprint manifest.
- **optimize_lighthouse_delivery.py** — replaces blocking third-party analytics
  and icon delivery with local/deferred loaders and makes hero copy visible
  without waiting for the animation observer. Analytics calls queue immediately;
  the remote library loads on interaction or after page load when the browser is
  idle.
- **build_lucide_subset.py** — maintains the licensed local icon set, including
  icons selected dynamically at runtime.
- **check_editorial_sources.py** — checks the curated primary-source URLs used
  by reviewed strategy guides and fails on unreachable, 404, 410, or server-error
  sources while reporting access-restricted responses separately.

## IndexNow

`submit_indexnow.py` runs from `.github/workflows/indexnow.yml` on every push to
`master` and tells Bing and the other IndexNow engines which pages changed.

- `index.html` is `https://propellerpicks.com/`, `<path>/index.html` is
  `https://propellerpicks.com/<path>/`, and other `.html` files keep their name.
- Only pages that qualify for `sitemap.xml` count. Noindex pages, aliases, and
  internal folders are ignored.
- Edits to code, data, shared navigation, or the footer do not count.
- Commits from the daily content, SEO maintenance, and picks snapshot jobs are
  ignored. When a daily job's commit message changes, update `DAILY_SUBJECT`.
- Each page is submitted only after the change is on the live site.
- More than 50 changed pages in one push are logged and not submitted.

Preview a commit range without contacting IndexNow:

```bash
python3 scripts/submit_indexnow.py --base <old commit> --head <new commit> --dry-run
```

Verification:

```bash
python3 scripts/check_site_consistency.py
python3 scripts/apply_site_shell.py --check --include-home
python3 scripts/normalize_entity_metadata.py --check
python3 scripts/normalize_alias_metadata.py --check
python3 scripts/normalize_analyzer_archive_language.py --check
python3 scripts/normalize_sport_hub_links.py --check
python3 scripts/normalize_coverage_claims.py --check
python3 scripts/normalize_strategy_claims.py --check
python3 scripts/normalize_access_language.py --check
python3 scripts/set_archive_indexing.py --check
python3 scripts/sync_faq_schema.py --check
python3 scripts/check_schema_parity.py
python3 scripts/check_structured_data_contracts.py
python3 scripts/check_product_fact_consistency.py
python3 scripts/check_ai_search_assets.py
python3 scripts/test_platform_intent_ownership.py
python3 scripts/build_lucide_subset.py --check
python3 scripts/check_editorial_sources.py
python3 scripts/optimize_lighthouse_delivery.py --check
python3 scripts/generate_help_pages.py --check
python3 scripts/generate_comparison_pages.py --check
python3 scripts/generate_sport_answer_modules.py --check
python3 scripts/generate_platform_answer_modules.py --check
python3 -m unittest scripts/test_ai_search_assets.py
python3 -m unittest scripts/test_schema_contracts.py
python3 -m unittest scripts/test_sport_answer_modules.py
python3 -m unittest scripts/test_seo_audit_remediation.py
python3 -m unittest scripts/test_lighthouse_delivery.py
node --test scripts/test_analyzer_sport_query.mjs
python3 -m unittest scripts/test_nfl_launch_readiness.py
python3 scripts/generate_sitemap.py --check
```
