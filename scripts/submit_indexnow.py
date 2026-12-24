#!/usr/bin/env python3
"""Tell IndexNow which public pages a push to master changed.

Only pages that belong in sitemap.xml are eligible, and only when the content a
visitor reads was added, changed, or removed. Commits from the daily content
jobs are ignored. See "IndexNow" in scripts/README.md for the rules.

Network trouble is logged as a warning and never fails the run.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from scripts import generate_sitemap as sitemap

ENDPOINT = "https://api.indexnow.org/indexnow"
# Public by design: IndexNow proves ownership by reading this file on the site.
KEY = "ee229a1e22df4bd9af08e76789aab7af"
MAX_URLS = 50
DEPLOY_TIMEOUT = 15 * 60
POLL_SECONDS = 20
USER_AGENT = "indexnow-submit/1.0"

BOT_AUTHORS = {"seo-maintenance", "picks-snapshot"}
DAILY_SUBJECT = re.compile(
    r"^(blog: add daily picks"
    r"|blog: add .+ weekly results"
    r"|blog: update index with per-sport results"
    r"|analyzer: update \d+ \+ add \d+ player pages"
    r"|analyzer: permanent player pages)",
    re.I,
)


def git(*args: str) -> str | None:
    result = subprocess.run(
        ["git", *args], cwd=sitemap.ROOT, capture_output=True, text=True, errors="ignore"
    )
    return result.stdout if result.returncode == 0 else None


def is_automated(author: str, subject: str) -> bool:
    return author in BOT_AUTHORS or bool(DAILY_SUBJECT.match(subject))


def edited_files(base: str, head: str) -> set[str]:
    """HTML files touched by commits that did not come from the daily jobs."""
    log = git("log", "--first-parent", "--format=%H%x09%an%x09%s", f"{base}..{head}") or ""
    files: set[str] = set()
    for line in log.splitlines():
        sha, author, subject = line.split("\t", 2)
        if is_automated(author, subject):
            print(f"Ignoring daily refresh commit {sha[:9]}: {subject}")
            continue
        # Comparing with the first parent covers squash and merge commits alike.
        names = git("diff", "--no-renames", "--name-only", "-z", f"{sha}^1", sha) or ""
        files.update(name for name in names.split("\0") if name.endswith(".html"))
    return files


def change_kind(rel: str, before: str | None, after: str | None) -> str | None:
    """Return added, changed, removed, or None when there is nothing to submit."""
    path = pathlib.Path(rel)
    was_public = before is not None and sitemap.is_indexable(path, before)
    is_public = after is not None and sitemap.is_indexable(path, after)
    if is_public and not was_public:
        return "added"
    if was_public and not is_public:
        return "removed"
    if was_public and is_public and sitemap.digest(before, True) != sitemap.digest(after, True):
        return "changed"
    return None


def collect(base: str, head: str) -> dict[str, tuple[str, str | None]]:
    """Map each URL to submit to its kind of change and its previous source."""
    changes = {}
    for rel in sorted(edited_files(base, head)):
        before, after = git("show", f"{base}:{rel}"), git("show", f"{head}:{rel}")
        kind = change_kind(rel, before, after)
        if kind:
            changes[sitemap.page_url(pathlib.Path(rel))] = (kind, before)
    return changes


def is_live(url: str, kind: str, before: str | None, status: int, source: str) -> bool:
    """Check that the live site already shows this change."""
    path = pathlib.Path(url.removeprefix(f"{sitemap.BASE}/") or ".")
    rel = path if url.endswith(".html") else path / "index.html"
    public = status == 200 and sitemap.is_indexable(rel, source)
    if kind == "removed":
        return status in (404, 410) or (status == 200 and not public)
    if kind == "changed":
        return public and sitemap.digest(source, True) != sitemap.digest(before or "", True)
    return public


def fetch(url: str) -> tuple[int, str]:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Cache-Control": "no-cache"})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, response.read().decode("utf-8", errors="ignore")
    except urllib.error.HTTPError as error:
        return error.code, ""
    except OSError:
        return 0, ""


def wait_until_live(changes: dict[str, tuple[str, str | None]], timeout: float = DEPLOY_TIMEOUT) -> list[str]:
    """Return the URLs whose change is live; drop any that never appear."""
    deadline = time.monotonic() + timeout
    pending = dict(changes)
    while True:
        for url, (kind, before) in list(pending.items()):
            if is_live(url, kind, before, *fetch(url)):
                print(f"Live: {url}")
                del pending[url]
        if not pending or time.monotonic() >= deadline:
            break
        time.sleep(POLL_SECONDS)
    for url in pending:
        print(f"::warning::Not submitted, the change did not appear on the live site in time: {url}")
    return [url for url in changes if url not in pending]


def payload(urls: list[str]) -> dict:
    return {
        "host": sitemap.BASE.removeprefix("https://"),
        "key": KEY,
        "keyLocation": f"{sitemap.BASE}/{KEY}.txt",
        "urlList": urls,
    }


def submit(urls: list[str], attempts: int = 3, delay: float = 60) -> bool:
    request = urllib.request.Request(
        ENDPOINT,
        data=json.dumps(payload(urls)).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8", "User-Agent": USER_AGENT},
        method="POST",
    )
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                print(f"IndexNow accepted {len(urls)} URL(s): HTTP {response.status}")
                return True
        except urllib.error.HTTPError as error:
            problem, retry = f"HTTP {error.code}", error.code == 429 or error.code >= 500
        except OSError as error:
            problem, retry = str(error), True
        print(f"IndexNow attempt {attempt} failed: {problem}")
        if not retry:
            break
        if attempt < attempts:
            time.sleep(delay * attempt)
    print(f"::warning::IndexNow did not accept the submission ({problem}). The site itself is unaffected.")
    return False


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True, help="Commit before the push")
    parser.add_argument("--head", required=True, help="Commit after the push")
    parser.add_argument("--dry-run", action="store_true", help="List the URLs without contacting IndexNow")
    args = parser.parse_args()

    for commit in (args.base, args.head):
        if git("rev-parse", "--verify", "--quiet", "--end-of-options", f"{commit}^{{commit}}") is None:
            print(f"::warning::Commit {commit} is not in this history, so there is nothing to compare. Skipping.")
            return

    changes = collect(args.base, args.head)
    if not changes:
        print("No public page changed. Nothing to submit.")
        return
    for url, (kind, _) in changes.items():
        print(f"{kind}: {url}")
    if len(changes) > MAX_URLS:
        print(f"::warning::{len(changes)} pages changed, over the limit of {MAX_URLS}. Not submitting in bulk; the sitemap covers this.")
        return
    if args.dry_run:
        print("Dry run. Would send:")
        print(json.dumps(payload(list(changes)), indent=2))
        return
    urls = wait_until_live(changes)
    if urls:
        submit(urls)


if __name__ == "__main__":
    main()
