"""Brevo delivered/bounced results for campaign emails, and the webhook's token check."""

import os
import unittest
from unittest import mock


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class BrevoEventsTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.database import Base, SessionLocal, engine
        from app.models.admin_email_campaign import AdminEmailCampaign
        from app.models.email_delivery import EmailDelivery

        Base.metadata.create_all(engine)
        self.Delivery = EmailDelivery
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self.campaign = AdminEmailCampaign(kind="user_email", mode="broadcast", subject="brevo-test", body="x")
        self.db.add(self.campaign)
        self.db.commit()
        self.addCleanup(self._wipe)
        self.rows = {}
        for i, key in enumerate(("ok", "hard", "soft", "softok")):
            row = EmailDelivery(campaign_id=self.campaign.id, email=f"b{i}@test.local", resend_email_id=f"<m{i}@relay>")
            self.db.add(row)
            self.rows[key] = row
        self.db.commit()

    def _wipe(self):
        self.db.rollback()
        self.db.query(self.Delivery).filter(self.Delivery.campaign_id == self.campaign.id).delete()
        self.db.delete(self.campaign)
        self.db.commit()

    def test_webhook_events_set_outcomes(self):
        from app.services.brevo_events import apply_webhook

        applied = apply_webhook(
            self.db,
            [
                {"event": "delivered", "message-id": "<m0@relay>", "date": "2026-12-25 10:08:13"},
                {"event": "hard_bounce", "message-id": "<m1@relay>", "reason": "550 user\n does not exist"},
                {"event": "soft_bounce", "message-id": "<m2@relay>", "reason": "inbox full"},
                {"event": "soft_bounce", "message-id": "<m3@relay>", "reason": "try later"},
                {"event": "delivered", "message-id": "<m3@relay>"},
                {"event": "opened", "message-id": "<m0@relay>"},
                {"event": "delivered", "message-id": "<unknown@relay>"},
            ],
        )
        self.assertEqual(applied, 5)
        for row in self.rows.values():
            self.db.refresh(row)
        self.assertIsNotNone(self.rows["ok"].delivered_at)
        self.assertEqual(self.rows["hard"].failure_reason, "550 user does not exist")
        self.assertTrue(self.rows["soft"].failure_reason.startswith("Temporary: "))
        self.assertIsNotNone(self.rows["softok"].delivered_at)
        self.assertIsNone(self.rows["softok"].failed_at)

    def test_api_names_with_brevo_timestamps(self):
        from app.services.brevo_events import apply_event

        self.assertTrue(apply_event(self.db, "<m1@relay>", "hardBounces", "gone", "2026-12-25T10:08:25.000+01:00"))
        self.db.refresh(self.rows["hard"])
        self.assertEqual(self.rows["hard"].failed_at.hour, 9)


class BrevoWebhookTokenTest(unittest.TestCase):
    def test_token_required(self):
        from app.api.endpoints import webhooks_brevo

        with mock.patch.object(webhooks_brevo.settings, "brevo_webhook_token", "s3cret"):
            self.assertTrue(webhooks_brevo._authorized("s3cret", None))
            self.assertTrue(webhooks_brevo._authorized(None, "Bearer s3cret"))
            self.assertFalse(webhooks_brevo._authorized("wrong", None))
            self.assertFalse(webhooks_brevo._authorized(None, None))
        with mock.patch.object(webhooks_brevo.settings, "brevo_webhook_token", None):
            self.assertFalse(webhooks_brevo._authorized("anything", None))


if __name__ == "__main__":
    unittest.main()
