"""Campaign email tracking: links and pixel in the email, who opened/clicked, delivery
webhooks, and the performance figures. The database tests need TEST_DATABASE_URL."""

import html
import os
import re
import unittest
from unittest import mock

PAGE = (
    '<html><body><a href="https://www.glucoforager.com/blog/x?a=1&amp;b=2">Read</a>'
    '<a style="x" href="mailto:hello@glucoforager.com">Mail</a>'
    '<a href="https://www.glucoforager.com/unsubscribe?token=abc">Unsubscribe</a></body></html>'
)


def _tracked_link(body):
    return html.unescape(re.search(r'href="([^"]*/api/e/c/[^"]*)"', body).group(1))


class AddTrackingTest(unittest.TestCase):
    def test_links_and_pixel(self):
        from app.services.email_tracking import add_tracking

        body = add_tracking(PAGE, 7)
        self.assertEqual(body.count("/api/e/c/7/"), 1)
        self.assertIn("u=https%3A%2F%2Fwww.glucoforager.com%2Fblog%2Fx%3Fa%3D1%26b%3D2", body)
        self.assertIn('href="mailto:hello@glucoforager.com"', body)
        self.assertIn('href="https://www.glucoforager.com/unsubscribe?token=abc"', body)
        self.assertRegex(body, r'/api/e/o/7/[0-9a-f]{32}\.gif"[^>]*/></body>')

    def test_signatures_are_tied_to_the_person_and_link(self):
        from app.services.email_tracking import _signature, valid_click, valid_open

        sig = _signature("click", 7, "https://a.com")
        self.assertTrue(valid_click(7, sig, "https://a.com"))
        self.assertFalse(valid_click(8, sig, "https://a.com"))
        self.assertFalse(valid_click(7, sig, "https://evil.com"))
        self.assertFalse(valid_open(7, sig))
        self.assertFalse(valid_open(7, "é"))

    def test_untracked_emails_are_unchanged(self):
        from app.services import email_service

        with mock.patch.object(email_service, "_send_email", return_value="id") as send:
            email_service.send_newsletter_email("a@b.com", "S", PAGE)
        self.assertEqual(send.call_args.args[2], PAGE)


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class EmailTrackingDbTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker

        import app.models  # noqa: F401
        from app.api.admin_dependencies import get_current_admin
        from app.api.endpoints import admin_email_performance, email_tracking, webhooks_resend
        from app.database import Base, get_db

        cls.engine = create_engine(os.environ["TEST_DATABASE_URL"])
        Base.metadata.create_all(cls.engine)
        cls.Session = sessionmaker(bind=cls.engine)

        def _db():
            db = cls.Session()
            try:
                yield db
            finally:
                db.close()

        api = FastAPI()
        for module in (admin_email_performance, email_tracking, webhooks_resend):
            api.include_router(module.router, prefix="/api")
        api.dependency_overrides[get_db] = _db
        api.dependency_overrides[get_current_admin] = lambda: None
        cls.client = TestClient(api)

    def setUp(self):
        from app.models.admin_email_campaign import AdminEmailCampaign
        from app.models.email_delivery import EmailDelivery
        from app.models.user import User

        self.db = self.Session()
        self.db.query(EmailDelivery).delete()
        self.db.query(AdminEmailCampaign).delete()
        self.db.query(User).filter(User.email.like("%@track.test")).delete()
        self.user = User(email="Ann@track.test", hashed_password="x", full_name="Ann Reader")
        self.campaign = AdminEmailCampaign(kind="blog_all_users", mode="broadcast", subject="50% carbs", body="b")
        self.db.add_all([self.user, self.campaign])
        self.db.commit()
        self.bodies = {}

    def tearDown(self):
        self.db.close()

    def _send(self, email):
        from app.services.email_tracking import add_tracking, send_tracked

        def send(delivery_id):
            self.bodies[email] = add_tracking(PAGE, delivery_id)
            return f"re_{email}"

        send_tracked(self.db, campaign_id=self.campaign.id, email=email, send=send)

    def _event(self, email, kind, **data):
        with mock.patch("app.api.endpoints.webhooks_resend.settings") as settings:
            settings.resend_webhook_secret = None
            return self.client.post(
                "/api/webhooks/resend", json={"type": kind, "data": {"email_id": f"re_{email}", **data}}
            ).json()

    def _click(self, email, method="GET"):
        link = _tracked_link(self.bodies[email])
        return self.client.request(method, link[link.index("/api/e/") :], follow_redirects=False)

    def test_full_journey(self):
        for email in ("ann@track.test", "ben@track.test", "cat@track.test"):
            self._send(email)
        self._event("ann@track.test", "email.delivered")
        self._event("ben@track.test", "email.delivered")
        self._event("cat@track.test", "email.bounced", bounce={"message": "No such mailbox"})
        self.assertFalse(self._event("stranger", "email.delivered")["handled"])

        pixel = re.search(r"/api/e/o/[^\"]+", self.bodies["ben@track.test"]).group(0)
        for _ in range(2):
            self.assertEqual(self.client.get(pixel).headers["content-type"], "image/gif")

        self._click("ann@track.test", "HEAD")  # link checkers don't count
        for _ in range(2):
            reply = self._click("ann@track.test")
            self.assertEqual(reply.headers["location"], "https://www.glucoforager.com/blog/x?a=1&b=2")

        data = self.client.get("/api/admin/email-performance?source=blog&q=50%25").json()
        row = data["items"][0]
        self.assertEqual(
            [row[k] for k in ("sent", "delivered", "opened", "clicked", "failed", "open_rate", "click_rate")],
            [3, 2, 2, 1, 1, 100, 50],
        )
        self.assertEqual(data["totals"]["sent"], 3)
        self.assertEqual(self.client.get("/api/admin/email-performance?source=newsletter").json()["total"], 0)

        url = f"/api/admin/email-performance/{self.campaign.id}/recipients"
        everyone = self.client.get(url).json()
        self.assertEqual(everyone["counts"], {"all": 3, "opened": 2, "clicked": 1, "not_opened": 0, "failed": 1, "waiting": 0, "unsubscribed": 0})
        self.assertEqual(everyone["top_links"][0]["clicks"], 2)
        clicked = self.client.get(url + "?show=clicked").json()["items"]
        self.assertEqual([(i["name"], i["email"], i["click_count"]) for i in clicked], [("Ann Reader", "ann@track.test", 2)])
        self.assertEqual(clicked[0]["links"][0]["clicks"], 2)
        self.assertEqual(self.client.get(url + "?show=failed").json()["items"][0]["failure_reason"], "No such mailbox")
        self.assertEqual(self.client.get(url + "?q=reader").json()["total"], 1)

    def test_tampered_link_goes_home_and_counts_nothing(self):
        self._send("ann@track.test")
        link = _tracked_link(self.bodies["ann@track.test"]).split("?")[0]
        reply = self.client.get(link[link.index("/api/e/") :] + "?u=https://evil.com", follow_redirects=False)
        self.assertNotIn("evil", reply.headers["location"])
        self.assertEqual(self.client.get("/api/admin/email-performance").json()["items"][0]["clicked"], 0)

    def test_unsubscribe_is_credited_and_deleting_a_user_removes_their_records(self):
        from app.models.email_delivery import EmailDelivery
        from app.services.email_tracking import record_unsubscribe
        from app.services.user_deletion_service import hard_delete_user

        self._send("ann@track.test")
        self._click("ann@track.test")
        record_unsubscribe(self.db, "Ann@track.test")
        self.assertEqual(self.client.get("/api/admin/email-performance").json()["items"][0]["unsubscribed"], 1)
        hard_delete_user(self.db, self.user)
        self.db.commit()
        self.assertEqual(self.db.query(EmailDelivery).count(), 0)

    def test_sends_still_go_out_when_tracking_fails(self):
        from app.services.email_tracking import send_tracked

        sent = []
        send_tracked(self.db, campaign_id=-1, email="ann@track.test", send=lambda d: sent.append(d))
        self.assertEqual(sent, [None])
