"""Admin push campaigns: tickets, receipts, dead tokens, scheduled sends, test sends."""

import os
import unittest
from datetime import datetime, timedelta
from unittest import mock


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class PushCampaignsTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.database import Base, SessionLocal, engine
        from app.models.admin_push_campaign import AdminPushCampaign
        from app.models.admin_push_send import AdminPushSend, AdminPushTicket
        from app.models.push_token import PushToken
        from app.models.user import User

        Base.metadata.create_all(engine)
        self.M = dict(Campaign=AdminPushCampaign, Send=AdminPushSend, Ticket=AdminPushTicket, Token=PushToken, User=User)
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self._wipe()
        self.addCleanup(self._wipe)
        self.users = []
        for i, tier in enumerate(("free", "premium")):
            u = User(email=f"pushc-{i}@test.local", hashed_password="x", subscription_tier=tier)
            self.db.add(u)
            self.users.append(u)
        self.db.commit()
        self.tokens = []
        for i, (u, platform) in enumerate([(self.users[0], "android"), (self.users[0], "ios"), (self.users[1], "android")]):
            t = PushToken(user_id=u.id, provider="expo", platform=platform, token=f"ExponentPushToken[pushc{i}]", enabled=True)
            self.db.add(t)
            self.tokens.append(t)
        self.db.commit()
        self.campaign = AdminPushCampaign(title="Hi", body="There", audience="all", status="draft", deeplink="LogMeal")
        self.db.add(self.campaign)
        self.db.commit()

    def _wipe(self):
        M = self.M
        self.db.rollback()
        ids = [u.id for u in self.db.query(M["User"]).filter(M["User"].email.like("pushc-%"))]
        camp = [c.id for c in self.db.query(M["Campaign"]).filter(M["Campaign"].title.in_(["Hi", "Later"]))]
        if camp:
            sends = [s.id for s in self.db.query(M["Send"]).filter(M["Send"].campaign_id.in_(camp))]
            if sends:
                self.db.query(M["Ticket"]).filter(M["Ticket"].push_send_id.in_(sends)).delete(synchronize_session=False)
                self.db.query(M["Send"]).filter(M["Send"].id.in_(sends)).delete(synchronize_session=False)
            self.db.query(M["Campaign"]).filter(M["Campaign"].id.in_(camp)).delete(synchronize_session=False)
        if ids:
            self.db.query(M["Token"]).filter(M["Token"].user_id.in_(ids)).delete(synchronize_session=False)
            self.db.query(M["User"]).filter(M["User"].id.in_(ids)).delete(synchronize_session=False)
        self.db.commit()

    def _result(self, tickets):
        from app.services.expo_push_service import ExpoPushResult

        ok = sum(1 for t in tickets if t.get("status") == "ok")
        return ExpoPushResult(success_count=ok, failure_count=len(tickets) - ok, failures=[], tickets=tickets)

    def _send(self, tickets, only_user_id=None, mode="send_now"):
        from app.services import push_campaigns

        send = push_campaigns.create_send(self.db, self.campaign.id, mode)
        with mock.patch.object(push_campaigns, "send_expo_push_messages", return_value=self._result(tickets)) as m:
            push_campaigns.run_send(send.id, only_user_id)
        self.db.expire_all()
        return self.db.get(self.M["Send"], send.id), m

    def test_send_records_tickets_and_keeps_tokens_on_credentials_error(self):
        send, m = self._send(
            [
                {"status": "ok", "id": "t-a"},
                {"status": "error", "message": "no key", "details": {"error": "InvalidCredentials"}},
                {"status": "error", "message": "gone", "details": {"error": "DeviceNotRegistered"}},
            ]
        )
        self.assertEqual((send.status, send.total_tokens, send.success_count, send.failure_count), ("sent", 3, 1, 2))
        self.assertEqual(m.call_args[0][0][0]["data"]["deeplink"], "LogMeal")
        enabled = {t.id: t.enabled for t in self.db.query(self.M["Token"]).filter(self.M["Token"].id.in_([t.id for t in self.tokens]))}
        self.assertEqual(sorted(enabled.values()), [False, True, True])  # only DeviceNotRegistered switched off
        self.assertTrue(enabled[self.tokens[1].id])

    def test_receipts_update_delivered_and_failed(self):
        from app.services import push_campaigns

        send, _ = self._send([{"status": "ok", "id": "r1"}, {"status": "ok", "id": "r2"}, {"status": "ok", "id": "r3"}])
        self.db.query(self.M["Ticket"]).filter(self.M["Ticket"].push_send_id == send.id).update(
            {self.M["Ticket"].created_at: datetime.utcnow() - timedelta(minutes=5)}
        )
        self.db.commit()
        receipts = {"r1": {"status": "ok"}, "r2": {"status": "error", "details": {"error": "DeviceNotRegistered"}}}
        with mock.patch.object(push_campaigns, "get_expo_receipts", return_value=receipts):
            self.assertEqual(push_campaigns.check_receipts(self.db), 2)
        self.db.expire_all()
        send = self.db.get(self.M["Send"], send.id)
        self.assertEqual((send.delivered_count, send.receipt_failed_count), (1, 1))
        self.assertIsNone(send.receipts_checked_at)  # r3 still waiting
        with mock.patch.object(push_campaigns, "get_expo_receipts", return_value={"r3": {"status": "ok"}}):
            push_campaigns.check_receipts(self.db)
        self.db.expire_all()
        send = self.db.get(self.M["Send"], send.id)
        self.assertEqual(send.delivered_count, 2)
        self.assertIsNotNone(send.receipts_checked_at)

    def test_test_send_only_reaches_that_user(self):
        send, m = self._send([{"status": "ok", "id": "x"}], only_user_id=self.users[1].id, mode="test")
        self.assertEqual(len(m.call_args[0][0]), 1)
        self.assertEqual(m.call_args[0][0][0]["to"], "ExponentPushToken[pushc2]")

    def test_premium_audience(self):
        self.campaign.audience = "premium"
        self.db.commit()
        _, m = self._send([{"status": "ok", "id": "p"}])
        self.assertEqual([x["to"] for x in m.call_args[0][0]], ["ExponentPushToken[pushc2]"])

    def test_scheduled_campaign_claimed_once(self):
        from app.services import push_campaigns

        later = self.M["Campaign"](title="Later", body="b", audience="all", status="draft",
                                   scheduled_at=datetime.utcnow() - timedelta(seconds=5))
        future = self.M["Campaign"](title="Later", body="b", audience="all", status="draft",
                                    scheduled_at=datetime.utcnow() + timedelta(hours=1))
        self.db.add_all([later, future])
        self.db.commit()
        self.assertEqual(push_campaigns.claim_due_campaigns(self.db), [later.id])
        self.assertEqual(push_campaigns.claim_due_campaigns(self.db), [])

    def test_admin_list_shows_state_and_audiences(self):
        from app.api.endpoints.admin_push_campaigns import list_campaigns

        self._send([{"status": "ok", "id": "l1"}, {"status": "ok", "id": "l2"}, {"status": "ok", "id": "l3"}])
        data = list_campaigns(db=self.db, current_admin=None)
        item = next(i for i in data["items"] if i["id"] == self.campaign.id)
        self.assertEqual(item["state"], "sent")
        self.assertEqual(item["latest_send"]["accepted"], 3)
        self.assertEqual(item["latest_send"]["pending"], 3)
        self.assertGreaterEqual(data["audiences"]["premium"]["devices"], 1)


if __name__ == "__main__":
    unittest.main()
