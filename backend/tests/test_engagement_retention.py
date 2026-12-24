"""Retention tracking, come-back nudges and the weekly recap push. Needs TEST_DATABASE_URL."""

import os
import unittest
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from unittest import mock

EMAIL_PREFIX = "engage-"


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class EngagementTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.database import Base, SessionLocal, engine
        from app.models.app_setting import AppSetting
        from app.models.meal_log_entry import MealLogEntry
        from app.models.push_token import PushToken
        from app.models.user import User
        from app.models.user_active_day import UserActiveDay
        from app.models.user_activity_event import UserActivityEvent
        from app.services import engagement_service

        Base.metadata.create_all(engine)
        self.es = engagement_service
        self.M = SimpleNamespace(User=User, Token=PushToken, Day=UserActiveDay, Event=UserActivityEvent,
                                 Meal=MealLogEntry, Setting=AppSetting)
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self._wipe()
        self.addCleanup(self._wipe)
        self.pushes = []
        p = mock.patch.object(engagement_service, "send_expo_push_messages",
                              lambda msgs: (self.pushes.extend(msgs), SimpleNamespace(success_count=len(msgs)))[1])
        p.start()
        self.addCleanup(p.stop)
        self.emails = []
        p2 = mock.patch("app.services.email_service.send_comeback_email",
                        lambda to, uid, **c: self.emails.append((to, c["subject"])))
        p2.start()
        self.addCleanup(p2.stop)
        # 12:10 UTC on a Wednesday: inside the come-back window for users on UTC.
        self.now = datetime(2026, 12, 23, 12, 10)

    def _wipe(self):
        M = self.M
        ids = [u.id for u in self.db.query(M.User).filter(M.User.email.like(EMAIL_PREFIX + "%"))]
        if ids:
            for model in (M.Token, M.Day, M.Event, M.Meal):
                self.db.query(model).filter(model.user_id.in_(ids)).delete(synchronize_session=False)
            self.db.query(M.User).filter(M.User.id.in_(ids)).delete(synchronize_session=False)
        self.db.query(M.Setting).filter(M.Setting.key.like("engagement_%")).delete(synchronize_session=False)
        self.db.commit()

    def user(self, name, signed_up_days_ago, *, push=True, offset=0, opt_out=False):
        M = self.M
        u = M.User(email=f"{EMAIL_PREFIX}{name}@test.local", hashed_password="x", full_name="Sam Taylor",
                   created_at=self.now - timedelta(days=signed_up_days_ago), utc_offset_minutes=offset,
                   dunning_opt_out=opt_out)
        self.db.add(u)
        self.db.commit()
        if push:
            self.db.add(M.Token(user_id=u.id, provider="expo", token=f"ExponentPushToken[{name}]", enabled=True))
            self.db.commit()
        return u

    def active(self, user, *days_ago):
        for d in days_ago:
            self.db.add(self.M.Day(user_id=user.id, day=self.now.date() - timedelta(days=d)))
        self.db.commit()

    # ── daily-use tracking ──
    def test_touch_records_one_active_day_per_day(self):
        from app.services.user_activity_service import touch_user_activity

        u = self.user("touch", 1, push=False)
        u.last_active_at = datetime.utcnow() - timedelta(days=1)
        self.db.commit()
        touch_user_activity(self.db, u)
        touch_user_activity(self.db, u, min_interval_seconds=0)
        days = self.db.query(self.M.Day).filter(self.M.Day.user_id == u.id).all()
        self.assertEqual([d.day for d in days], [datetime.utcnow().date()])

    # ── retention ──
    def test_retention_counts_regular_users_only_when_weeks_have_passed(self):
        from app.services.retention_service import build_retention_report

        regular = self.user("regular", 35, push=False)
        self.active(regular, 35, 32, 26, 20, 9)  # signup day + weeks 1, 2, 3, 4
        drop = self.user("drop", 35, push=False)
        self.active(drop, 35, 33)  # only week 1
        young = self.user("young", 10, push=False)
        self.active(young, 10, 8)
        report = build_retention_report(self.db, weeks=12, today=self.now.date())
        old = next(c for c in report["cohorts"] if c["signups"] >= 2 and c["regular_eligible"])
        self.assertEqual((old["regular"], old["regular_eligible"]), (1, 2))
        self.assertEqual(old["week1"], 2)
        young_row = next(c for c in report["cohorts"]
                         if c["week_start"] <= (self.now.date() - timedelta(days=10)).isoformat() < (date.fromisoformat(c["week_start"]) + timedelta(days=7)).isoformat())
        self.assertEqual(young_row["regular_eligible"], 0)
        self.assertIsNone(young_row["regular_pct"])

    # ── come-back nudges ──
    def test_comeback_is_off_by_default(self):
        self.user("off", 3)
        self.es.run_comeback_job(self.now)
        self.assertEqual(self.pushes, [])

    def test_comeback_push_once_for_quiet_new_user(self):
        self.es.update_engagement_settings(self.db, comeback_enabled=True)
        u = self.user("quiet", 3)
        self.active(u, 3)
        self.es.run_comeback_job(self.now)
        self.assertEqual(len(self.pushes), 1)
        self.assertEqual(self.pushes[0]["data"]["deeplink"], "LogMeal")
        self.es.run_comeback_job(self.now + timedelta(minutes=15))
        self.es.run_comeback_job(self.now + timedelta(days=1))
        self.assertEqual(len(self.pushes), 1)

    def test_no_comeback_for_users_who_are_using_the_app(self):
        self.es.update_engagement_settings(self.db, comeback_enabled=True)
        u = self.user("busy", 3)
        self.active(u, 3, 1)
        self.es.run_comeback_job(self.now)
        self.assertEqual(self.pushes, [])

    def test_comeback_waits_for_local_lunchtime(self):
        self.es.update_engagement_settings(self.db, comeback_enabled=True)
        self.user("ny", 3, offset=-300)  # 07:10 in New York
        self.es.run_comeback_job(self.now)
        self.assertEqual(self.pushes, [])

    def test_comeback_email_without_push_and_respects_unsubscribe(self):
        self.es.update_engagement_settings(self.db, comeback_enabled=True)
        self.user("mail", 7, push=False)
        self.user("optout", 7, push=False, opt_out=True)
        self.es.run_comeback_job(self.now)
        self.assertEqual(self.emails, [(f"{EMAIL_PREFIX}mail@test.local", "One meal a day is enough")])

    # ── weekly recap ──
    def test_weekly_recap_on_sunday_evening_for_people_who_logged(self):
        self.es.update_engagement_settings(self.db, weekly_recap_enabled=True)
        sunday_6pm = datetime(2026, 12, 27, 18, 5)
        logger = self.user("logger", 30)
        idle = self.user("idle", 30)
        for carbs in (40, 50):
            self.db.add(self.M.Meal(user_id=logger.id, description="meal", carbs_g=carbs, logged_at=sunday_6pm - timedelta(days=2)))
        self.db.commit()
        self.es.run_weekly_recap_job(sunday_6pm)
        self.assertEqual(len(self.pushes), 1)
        self.assertEqual(self.pushes[0]["title"], "Your week: 2 meals logged")
        self.assertEqual(self.pushes[0]["data"]["deeplink"], "WeeklyRecap")
        self.es.run_weekly_recap_job(sunday_6pm + timedelta(minutes=15))
        self.assertEqual(len(self.pushes), 1)
        self.es.run_weekly_recap_job(datetime(2026, 12, 23, 18, 5))  # a Wednesday
        self.assertEqual(len(self.pushes), 1)
        self.assertIsNotNone(idle)


if __name__ == "__main__":
    unittest.main()
