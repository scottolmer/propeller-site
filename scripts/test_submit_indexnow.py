import contextlib
import io
import pathlib
import subprocess
import tempfile
import unittest
import urllib.error
from unittest import mock

from scripts import submit_indexnow as indexnow

BASE = "https://propellerpicks.com"


def page(url_path, text="Body", robots="index, follow", nav="Nav"):
    return (
        f'<html><head><title>T</title><meta name="robots" content="{robots}">'
        f'<link rel="canonical" href="{BASE}{url_path}"></head>'
        f"<body><nav>{nav}</nav><p>{text}</p></body></html>"
    )


class RepoCase(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = pathlib.Path(temp.name)
        patcher = mock.patch.object(indexnow.sitemap, "ROOT", self.root)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.run_git("init", "-q")
        self.base = self.commit({
            "index.html": page("/"),
            "guides/a/index.html": page("/guides/a/"),
            "guides/old/index.html": page("/guides/old/"),
            "picks/index.html": page("/picks/"),
            "blog/daily/2026-12-01.html": page("/blog/daily/2026-12-01.html", robots="noindex, follow"),
        })

    def run_git(self, *args):
        return subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, files, author="Editor", subject="Edit pages"):
        for rel, source in files.items():
            path = self.root / rel
            if source is None:
                path.unlink()
                continue
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(source, encoding="utf-8")
        self.run_git("add", "-A")
        self.run_git("-c", f"user.name={author}", "-c", "user.email=t@example.com", "commit", "-qm", subject)
        return self.run_git("rev-parse", "HEAD")

    def urls(self, base=None):
        with contextlib.redirect_stdout(io.StringIO()):
            changes = indexnow.collect(base or self.base, "HEAD")
        return {url: kind for url, (kind, _) in changes.items()}


class CollectTests(RepoCase):
    def test_added_changed_and_removed_pages_map_to_sitemap_urls(self):
        self.commit({
            "index.html": page("/", "New"),
            "guides/b/index.html": page("/guides/b/"),
            "guides/old/index.html": None,
        })
        self.assertEqual(self.urls(), {
            f"{BASE}/": "changed", f"{BASE}/guides/b/": "added", f"{BASE}/guides/old/": "removed",
        })

    def test_page_that_becomes_noindex_is_removed(self):
        self.commit({"guides/a/index.html": page("/guides/a/", robots="noindex")})
        self.assertEqual(self.urls(), {f"{BASE}/guides/a/": "removed"})

    def test_code_shell_noindex_alias_and_internal_changes_are_skipped(self):
        self.commit({
            "assets/app.js": "1",
            "scripts/tool.py": "1",
            "docs/note/index.html": page("/docs/note/"),
            "guides/a/index.html": page("/guides/a/", nav="New shared navigation"),
            "guides/alias/index.html": page("/guides/a/"),
            "blog/daily/2026-12-02.html": page("/blog/daily/2026-12-02.html", robots="noindex, follow"),
        })
        self.assertEqual(self.urls(), {})

    def test_daily_refresh_commits_are_skipped_but_editor_commits_in_the_same_push_count(self):
        self.commit({"picks/index.html": page("/picks/", "1")}, author="picks-snapshot", subject="chore: refresh picks snapshot")
        self.commit({"index.html": page("/", "2")}, subject="blog: add daily picks card for 2026-12-24")
        self.assertEqual(self.urls(), {})
        self.commit({"guides/a/index.html": page("/guides/a/", "Rewritten")})
        self.assertEqual(self.urls(), {f"{BASE}/guides/a/": "changed"})

    def test_merge_commit_reports_the_merged_branch(self):
        main = self.run_git("branch", "--show-current")
        self.run_git("checkout", "-qb", "feature")
        self.commit({"guides/b/index.html": page("/guides/b/")})
        self.run_git("checkout", "-q", main)
        self.run_git("-c", "user.name=E", "-c", "user.email=t@example.com", "merge", "-q", "--no-ff", "-m", "Merge pull request", "feature")
        self.assertEqual(self.urls(), {f"{BASE}/guides/b/": "added"})


class AutomatedCommitTests(unittest.TestCase):
    def test_editorial_blog_commit_is_not_mistaken_for_a_daily_job(self):
        self.assertTrue(indexnow.is_automated("Owner", "analyzer: update 0 + add 164 player pages for 2026-12-23"))
        self.assertTrue(indexnow.is_automated("Owner", "blog: add NFL weekly results for week ending 2026-12-20"))
        self.assertTrue(indexnow.is_automated("Owner", "blog: update index with per-sport results for 2026-12-20"))
        self.assertFalse(indexnow.is_automated("Owner", "blog: add article about payouts"))
        self.assertFalse(indexnow.is_automated("Owner", "analyzer: rewrite the hub introduction"))


class LiveTests(unittest.TestCase):
    url = f"{BASE}/guides/a/"

    def test_change_counts_as_live_only_after_the_old_version_is_gone(self):
        old, new = page("/guides/a/", "Old"), page("/guides/a/", "New")
        self.assertFalse(indexnow.is_live(self.url, "changed", old, 200, old))
        self.assertTrue(indexnow.is_live(self.url, "changed", old, 200, new))
        self.assertFalse(indexnow.is_live(self.url, "added", None, 404, ""))
        self.assertTrue(indexnow.is_live(self.url, "added", None, 200, new))
        self.assertTrue(indexnow.is_live(f"{BASE}/", "added", None, 200, page("/")))

    def test_removal_needs_a_real_answer_from_the_site(self):
        old = page("/guides/a/")
        self.assertFalse(indexnow.is_live(self.url, "removed", old, 200, old))
        self.assertFalse(indexnow.is_live(self.url, "removed", old, 0, ""))
        self.assertTrue(indexnow.is_live(self.url, "removed", old, 404, ""))

    def test_pages_that_never_go_live_are_dropped(self):
        with mock.patch.object(indexnow, "fetch", return_value=(404, "")), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(indexnow.wait_until_live({self.url: ("added", None)}, timeout=0), [])
        self.assertIn("::warning::", out.getvalue())


class SubmitTests(unittest.TestCase):
    def attempt(self, error):
        with mock.patch("urllib.request.urlopen", side_effect=error) as call, contextlib.redirect_stdout(io.StringIO()) as out:
            accepted = indexnow.submit([f"{BASE}/"], delay=0)
        return accepted, call.call_count, out.getvalue()

    def test_temporary_errors_are_retried_and_never_raise(self):
        busy = urllib.error.HTTPError(indexnow.ENDPOINT, 503, "busy", {}, None)
        for error in (busy, urllib.error.URLError("down"), TimeoutError()):
            accepted, calls, output = self.attempt(error)
            self.assertFalse(accepted)
            self.assertEqual(calls, 3)
            self.assertIn("::warning::", output)

    def test_rejection_is_not_retried(self):
        rejected = urllib.error.HTTPError(indexnow.ENDPOINT, 403, "key", {}, None)
        self.assertEqual(self.attempt(rejected)[:2], (False, 1))

    def test_key_matches_the_published_file(self):
        published = pathlib.Path(__file__).resolve().parents[1] / f"{indexnow.KEY}.txt"
        self.assertEqual(published.read_text(encoding="utf-8").strip(), indexnow.KEY)
        self.assertEqual(indexnow.payload([f"{BASE}/"])["keyLocation"], f"{BASE}/{published.name}")


class MainTests(RepoCase):
    def run_main(self, base, *extra):
        with mock.patch("sys.argv", ["x", "--base", base, "--head", "HEAD", *extra]), \
             mock.patch("urllib.request.urlopen", side_effect=AssertionError("network used")), \
             contextlib.redirect_stdout(io.StringIO()) as out:
            indexnow.main()
        return out.getvalue()

    def test_unknown_base_and_empty_push_skip_cleanly(self):
        self.assertIn("Skipping", self.run_main("0" * 40))
        self.assertIn("Nothing to submit", self.run_main(self.base))

    def test_bulk_change_is_never_submitted(self):
        self.commit({f"guides/g{n}/index.html": page(f"/guides/g{n}/") for n in range(indexnow.MAX_URLS + 1)})
        self.assertIn("Not submitting in bulk", self.run_main(self.base))


if __name__ == "__main__":
    unittest.main()
