"""Daily batches for blog, newsletter and user emails: the shared limit, picking up the
next day, opt-outs while waiting, and never emailing someone twice. Needs TEST_DATABASE_URL."""

import os
import unittest
from datetime import datetime, timedelta
from unittest import mock


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class CampaignQueueTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.core.config import settings
        from app.database import Base, SessionLocal, engine
        from app.models.admin_email_campaign import AdminEmailCampaign
        from app.models.blog_post import BlogPost
        from app.models.email_delivery import EmailDelivery
        from app.models.newsletter_signup import NewsletterSignup
        from app.models.user import User
        from app.services import campaign_queue

        Base.metadata.create_all(engine)
        self.queue, self.Campaign, self.Delivery, self.User, self.Signup = (
            campaign_queue, AdminEmailCampaign, EmailDelivery, User, NewsletterSignup
        )
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self.db.query(EmailDelivery).delete()
        self.db.query(AdminEmailCampaign).delete()
        self.db.query(BlogPost).filter(BlogPost.slug == "queue-post").delete()
        self.db.query(NewsletterSignup).delete()
        self.db.query(User).filter(User.email.like("%@queue.test")).delete()
        # Other tests leave users behind in the shared test database.
        self.db.query(User).update({User.dunning_opt_out: True})
        self.users = [User(email=f"u{i}@queue.test", hashed_password="x") for i in range(5)]
        self.post = BlogPost(slug="queue-post", title="Post", content="<p>Hi</p>", status="published")
        self.db.add_all(self.users + [self.post, NewsletterSignup(email="sub@queue.test", status="subscribed")])
        self.db.commit()

        self.sent, self.refuse = [], None

        def fake_send(to_email, subject, html_body, reply_to=None, *, raise_on_limit=False):
            if self.refuse:
                return self.refuse(to_email)
            self.sent.append((to_email, html_body))
            return f"re_{len(self.sent)}"

        for patch in (
            mock.patch("app.services.email_service._send_resend_email", fake_send),
            mock.patch.object(settings, "campaign_emails_per_day", 3),
        ):
            patch.start()
            self.addCleanup(patch.stop)

    def _queue(self, kind):
        campaign = self.Campaign(
            kind=kind, mode="broadcast", subject="S", body='<a href="https://x.com">x</a>', body_html=True,
            blog_post_id=self.post.id if kind.startswith("blog") else None,
        )
        self.queue.queue_campaign(self.db, campaign)
        return campaign

    def _next_day(self):
        self.db.query(self.Delivery).filter(self.Delivery.sent_at.isnot(None)).update(
            {self.Delivery.sent_at: self.Delivery.sent_at - timedelta(days=1)}
        )
        self.db.commit()

    def _people(self):
        return [email for email, _ in self.sent]

    def test_limit_is_shared_and_the_rest_go_out_on_later_days(self):
        blog = self._queue("blog_all_users")
        self._queue("newsletter")
        self.assertEqual(self.queue.send_waiting_emails(), 3)
        self.assertEqual(self._people()[0], "sub@queue.test")  # subscribers first
        self.assertEqual(self.queue.send_waiting_emails(), 0)
        self._next_day()
        self.assertEqual(self.queue.send_waiting_emails(), 3)
        self._next_day()
        self.assertEqual(self.queue.send_waiting_emails(), 0)
        self.assertEqual(sorted(self._people()), ["sub@queue.test", *[f"u{i}@queue.test" for i in range(5)]])
        self.db.refresh(blog)
        self.assertEqual((blog.sent_count, blog.total_count), (5, 5))

    def test_every_kind_is_tracked_and_can_be_unsubscribed(self):
        for kind in ("blog_newsletter", "blog_all_users", "newsletter", "user_email"):
            self.sent.clear()
            self._next_day()
            campaign = self._queue(kind)
            self.queue.send_waiting_emails()
            body = self.sent[0][1]
            self.assertIn("/api/e/o/", body, kind)
            self.assertIn("/api/e/c/", body, kind)
            self.assertIn("/unsubscribe?", body, kind)
            self.assertEqual("type=dunning" in body, kind in ("blog_all_users", "user_email"), kind)
            campaign.deleted_at = datetime.utcnow()
            self.db.commit()

    def test_people_who_opt_out_while_waiting_are_skipped(self):
        campaign = self._queue("user_email")
        self.queue.send_waiting_emails()
        waiting = self.db.query(self.Delivery).filter(self.Delivery.sent_at.is_(None)).first().email
        self.db.query(self.User).filter(self.User.email == waiting).update({self.User.dunning_opt_out: True})
        self.db.commit()
        self._next_day()
        self.assertEqual(self.queue.send_waiting_emails(), 1)
        self.assertNotIn(waiting, self._people())
        self.db.refresh(campaign)
        self.assertEqual((campaign.sent_count, campaign.total_count), (4, 4))

    def test_deleting_the_email_or_unpublishing_the_post_stops_the_rest(self):
        blog, other = self._queue("blog_all_users"), self._queue("user_email")
        self.post.status = "draft"
        other.deleted_at = datetime.utcnow()
        self.db.commit()
        self.assertEqual(self.queue.send_waiting_emails(), 0)
        self.assertEqual(blog.total_count, 5)

    def test_provider_limit_keeps_people_waiting(self):
        from app.services.email_service import EmailLimitReached

        def limit(_):
            raise EmailLimitReached("daily_quota_exceeded")

        self._queue("user_email")
        self.refuse = limit
        self.assertEqual(self.queue.send_waiting_emails(), 0)
        self.assertEqual(self.db.query(self.Delivery).filter(self.Delivery.sent_at.is_(None)).count(), 5)
        self.refuse = None
        self.assertEqual(self.queue.send_waiting_emails(), 3)

    def test_repeated_failures_stop_the_run(self):
        self._queue("user_email")
        self.refuse = lambda _: None
        with mock.patch.object(self.queue.settings, "campaign_emails_per_day", 50):
            self.assertEqual(self.queue.send_waiting_emails(), 0)
        self.assertEqual(self.db.query(self.Delivery).filter(self.Delivery.failed_at.isnot(None)).count(), 3)
        self.assertEqual(self.db.query(self.Delivery).filter(self.Delivery.sent_at.is_(None)).count(), 2)

    def test_two_runs_at_once_never_send_twice(self):
        self._queue("user_email")
        overlapping = []
        real = self.queue._send_next

        def during(db):
            overlapping.append(self.queue.send_waiting_emails())
            return real(db)

        with mock.patch.object(self.queue, "_send_next", during):
            self.assertEqual(self.queue.send_waiting_emails(), 3)
        self.assertEqual(set(overlapping), {0})
        self.assertEqual(len(set(self._people())), 3)

    def test_publishing_queues_once_and_marks_the_post(self):
        """Through the real blog endpoint, as the admin's tick box does."""
        from fastapi import BackgroundTasks
        from app.api.endpoints import admin_blog
        from app.models.admin_user import AdminUser

        admin = self.db.query(AdminUser).filter(AdminUser.email == "a@queue.test").first()
        if not admin:
            admin = AdminUser(email="a@queue.test", hashed_password="x")
            self.db.add(admin)
            self.db.commit()
        payload = admin_blog.BlogPostUpsertPayload(
            title="Post", slug="queue-post", content="<p>Hello there, reader</p>", status="published",
            notify_all_users=True, notify_newsletter=True,
        )
        tasks = BackgroundTasks()
        with mock.patch.object(admin_blog, "_ensure_staff_permission"), mock.patch.object(
            admin_blog, "cache"
        ) as cache, mock.patch.object(admin_blog, "_write_audit", create=True):
            cache.incr.return_value = 1
            request = mock.Mock(client=mock.Mock(host="127.0.0.1"), headers={})
            request.state.staff_user = None
            admin_blog.admin_update_post(request, self.post.id, payload, tasks, self.db, admin, None)
            with self.assertRaises(admin_blog.HTTPException):
                admin_blog.admin_update_post(request, self.post.id, payload, tasks, self.db, admin, None)
        self.assertEqual(self.db.query(self.Delivery).count(), 6)
        self.db.refresh(self.post)
        self.assertTrue(self.post.all_users_notified_at and self.post.newsletter_sent_at)


if __name__ == "__main__":
    unittest.main()
