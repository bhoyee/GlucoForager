"""IndexNow: new, changed and removed pages are reported once; scheduled posts wait
until they go live; a refused report is tried again. Needs TEST_DATABASE_URL."""

import os
import unittest
from datetime import datetime, timedelta
from types import SimpleNamespace
from unittest import mock

SITE = "https://www.glucoforager.com"


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class IndexNowTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.core.config import settings
        from app.database import Base, SessionLocal, engine
        from app.models.blog_post import BlogPost
        from app.models.indexnow_url import IndexNowUrl
        from app.services import indexnow

        Base.metadata.create_all(engine)
        self.indexnow, self.Post = indexnow, BlogPost
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self.db.query(IndexNowUrl).delete()
        self.db.query(BlogPost).delete()
        self.db.commit()

        self.recipes = [SimpleNamespace(id=7, name="Egg Salad", updated_at=datetime(2026, 12, 1), created_at=None)]
        patches = [
            mock.patch.object(settings, "indexnow_key", "k" * 32),
            mock.patch.object(settings, "site_url", SITE),
            mock.patch("app.api.endpoints.public_recipes._all_public", lambda db: list(self.recipes)),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        self.status = 202
        self.calls = []

        def fake_post(url, json, timeout):
            self.calls.append(json)
            return SimpleNamespace(status_code=self.status, text="")

        p = mock.patch("app.services.indexnow.httpx.post", fake_post)
        p.start()
        self.addCleanup(p.stop)

    def add_post(self, slug, published_at, status="published"):
        post = self.Post(slug=slug, title=slug, content="<p>x</p>", status=status, published_at=published_at)
        self.db.add(post)
        self.db.commit()
        return post

    def reported(self):
        self.db.expire_all()
        return self.calls[-1]["urlList"] if self.calls else []

    def test_reports_new_pages_once_with_the_key(self):
        now = datetime.utcnow()
        self.add_post("live", now - timedelta(hours=1))
        self.add_post("draft", now - timedelta(hours=1), status="draft")
        self.add_post("scheduled", now + timedelta(days=1))

        self.assertEqual(self.indexnow.report_changes(), 2)
        self.assertEqual(
            self.reported(),
            [f"{SITE}/blog/live", f"{SITE}/recipes/egg-salad-7", f"{SITE}/blog", f"{SITE}/recipes"],
        )
        body = self.calls[0]
        self.assertEqual(body["host"], "www.glucoforager.com")
        self.assertEqual(body["keyLocation"], f"{SITE}/{'k' * 32}.txt")

        self.assertEqual(self.indexnow.report_changes(), 0)
        self.assertEqual(len(self.calls), 1)

    def test_scheduled_posts_are_reported_when_they_go_live(self):
        post = self.add_post("soon", datetime.utcnow() + timedelta(days=1))
        self.indexnow.report_changes()
        self.assertNotIn(f"{SITE}/blog/soon", self.reported())
        post.published_at = datetime.utcnow() - timedelta(minutes=1)
        self.db.commit()
        self.indexnow.report_changes()
        self.assertEqual(self.reported(), [f"{SITE}/blog/soon", f"{SITE}/blog"])

    def test_edits_and_removals_are_reported(self):
        post = self.add_post("edited", datetime.utcnow() - timedelta(days=2))
        gone = self.add_post("gone", datetime.utcnow() - timedelta(days=2))
        self.indexnow.report_changes()

        post.updated_at = datetime.utcnow()
        gone.status = "draft"
        self.db.commit()
        self.assertEqual(self.indexnow.report_changes(), 2)
        self.assertEqual(self.reported(), [f"{SITE}/blog/edited", f"{SITE}/blog/gone", f"{SITE}/blog"])

        # A removed page is reported once, and again only if it comes back.
        self.assertEqual(self.indexnow.report_changes(), 0)
        gone.status = "published"
        self.db.commit()
        self.assertEqual(self.indexnow.report_changes(), 1)

    def test_refused_reports_are_tried_again(self):
        self.add_post("retry", datetime.utcnow() - timedelta(hours=1))
        self.status = 403
        self.assertEqual(self.indexnow.report_changes(), 0)
        self.status = 200
        self.assertEqual(self.indexnow.report_changes(), 2)

    def test_off_without_a_key(self):
        self.add_post("nokey", datetime.utcnow() - timedelta(hours=1))
        with mock.patch.object(self.indexnow.settings, "indexnow_key", None):
            self.assertEqual(self.indexnow.report_changes(), 0)
        self.assertEqual(self.calls, [])


if __name__ == "__main__":
    unittest.main()
