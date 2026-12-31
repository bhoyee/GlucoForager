"""Blog autopilot: keyword grouping, scoring, week planning dates and draft clean-up."""

import unittest
from datetime import date
from unittest import mock

from app.services import blog_autopilot
from app.services.blog_keyword_research import Candidate, Phrase, cluster, diverse, is_relevant, overlaps, score, topic_key


class KeywordTest(unittest.TestCase):
    def test_same_food_lands_in_one_topic(self):
        self.assertEqual(topic_key("is oatmeal good for diabetics"), topic_key("oatmeal for type 2 diabetes"))
        self.assertEqual(topic_key("can diabetics eat potatoes"), "potato")

    def test_medication_diagnosis_and_off_niche_searches_are_dropped(self):
        self.assertTrue(is_relevant("can diabetics eat watermelon"))
        for text in ("diabetic coma", "what to eat when blood sugar is low", "ozempic for diabetes", "signs of diabetes in women", "diabetic dog food", "metformin side effects diabetes"):
            self.assertFalse(is_relevant(text), text)

    def test_cluster_names_topic_after_most_widely_seen_phrase(self):
        phrases = {
            "oatmeal for diabetics": Phrase("oatmeal for diabetics", {("google", "us")}, 3),
            "is oatmeal good for diabetics": Phrase("is oatmeal good for diabetics", {("google", "us"), ("bing", "gb")}, 1),
        }
        [c] = cluster(phrases)
        self.assertEqual(c.keyword, "is oatmeal good for diabetics")
        self.assertEqual(len(c.phrases), 2)

    def test_existing_posts_block_overlapping_topics(self):
        self.assertTrue(overlaps(topic_key("best breakfast for diabetics"), topic_key("diabetic breakfast ideas best")))
        self.assertFalse(overlaps(topic_key("rice"), topic_key("watermelon")))

    def test_shortlist_limits_one_event_or_food_to_two_topics(self):
        cands = [Candidate(topic_key(k), k, [k], set(), 0) for k in (
            "diabetic christmas cookies", "diabetic christmas cake", "diabetic christmas pudding", "rice diabetes")]
        self.assertEqual([c.keyword for c in diverse(cands, 10)], ["diabetic christmas cookies", "diabetic christmas cake", "rice diabetes"])

    def test_volume_trend_and_reach_raise_the_score(self):
        base = Candidate("x", "x", ["x"], {("google", "us")}, 5)
        rich = Candidate("x", "x", ["x", "y"], {("google", "us"), ("bing", "gb")}, 0, bing_volume=5000, trend=1.5)
        self.assertGreater(score(rich), score(base))


class BingStatsTest(unittest.TestCase):
    def test_volume_and_trend_ignore_the_unfinished_current_week(self):
        from datetime import datetime, timedelta, timezone

        from app.services import blog_keyword_research as kr

        def week(days_ago, count):
            ms = int((datetime.now(timezone.utc) - timedelta(days=days_ago)).timestamp() * 1000)
            return {"Date": f"/Date({ms})/", "BroadImpressions": count}

        rows = [week(d, 10) for d in (63, 56, 49, 42)] + [week(d, 20) for d in (35, 28, 21, 14)] + [week(1, 3)]
        with mock.patch.object(kr, "_bing_api", return_value=rows):
            total, trend = kr.bing_keyword_stats(None, "x", "us")
        self.assertEqual(total, 80)
        self.assertAlmostEqual(trend, 2.0)


class PlanningTest(unittest.TestCase):
    def test_opportunity_score_explains_google_evidence_and_existing_coverage(self):
        topic = blog_autopilot.BlogTopic(keyword="insulin resistance breakfast ideas")
        self.assertIsNone(blog_autopilot.topic_opportunity(topic)["score"])
        topic.signals = {"search_console": {"impressions": 267, "position": 6.72}}
        partial = blog_autopilot.topic_opportunity(topic)
        self.assertTrue(partial["provisional"])
        self.assertEqual(partial["recommendation"], "Check the ranking page before publishing")
        topic.signals["google_monthly_searches"] = {"US": 170, "UK": 30}
        result = blog_autopilot.topic_opportunity(topic, {"id": 9, "title": "Existing breakfast guide"})
        self.assertFalse(result["provisional"])
        self.assertEqual(result["score"], 77)
        self.assertEqual(result["score"], sum(result["points"].values()))
        self.assertEqual(result["recommendation"], "Review matching published post")

    def test_paused_schedule_does_not_research_or_draft(self):
        with mock.patch("app.database.SessionLocal"), mock.patch.object(
            blog_autopilot, "schedule_enabled", return_value=False
        ), mock.patch.object(blog_autopilot, "plan_week") as plan, mock.patch.object(
            blog_autopilot, "claim_topic"
        ) as claim:
            blog_autopilot.run_weekly_plan_job()
            blog_autopilot.run_draft_day_job()
        plan.assert_not_called()
        claim.assert_not_called()

    def test_daily_drafts_are_optional(self):
        db = mock.Mock()
        db.get.return_value = None
        with mock.patch.object(blog_autopilot.settings, "blog_autopilot_daily_drafts", False):
            self.assertEqual(blog_autopilot.draft_weekdays(db), (0, 2, 4))
        with mock.patch.object(blog_autopilot.settings, "blog_autopilot_daily_drafts", True):
            self.assertEqual(blog_autopilot.draft_weekdays(db), tuple(range(7)))
            db.get.return_value = mock.Mock(value="0")
            self.assertEqual(blog_autopilot.draft_weekdays(db), (0, 2, 4))

    def test_sunday_plans_next_week_other_days_plan_this_week(self):
        self.assertEqual(blog_autopilot.planning_week(date(2026, 10, 25)), date(2026, 10, 26))  # Sunday
        self.assertEqual(blog_autopilot.planning_week(date(2026, 10, 28)), date(2026, 10, 26))  # Wednesday

    def test_reason_text_is_readable(self):
        text = blog_autopilot.reason_text(
            {"countries": ["gb", "us"], "engines": ["bing", "google"], "bing_volume": 1240, "trend": 1.35, "phrases": 4}
        )
        self.assertIn("UK+US", text)
        self.assertIn("1,240", text)
        self.assertIn("rising 35%", text)

    def test_topic_pick_falls_back_to_score_order_without_ai(self):
        cands = [Candidate(str(i), f"recipe {i}", [], set(), 0, score=10 - i) for i in range(8)]
        with mock.patch.object(blog_autopilot, "_ask_json", return_value=None):
            picks = blog_autopilot.choose_topics(cands, [], 6)
        self.assertEqual([p["candidate"].keyword for p in picks], [f"recipe {i}" for i in range(6)])

    def test_ai_picks_are_validated(self):
        cands = [Candidate(str(i), f"recipe {i}", [], set(), 0) for i in range(4)]
        reply = {"picks": [{"index": 2, "title_idea": "T"}, {"index": 2}, {"index": 99}, {"index": "1"}]}
        with mock.patch.object(blog_autopilot, "_ask_json", return_value=reply):
            picks = blog_autopilot.choose_topics(cands, [], 3)
        self.assertEqual([p["candidate"].keyword for p in picks], ["recipe 2"])
        self.assertEqual(picks[0]["title_idea"], "T")

    def test_practical_topics_take_priority_without_ai(self):
        cands = [
            Candidate(topic_key(keyword), keyword, [], set(), 0, score=score_value)
            for keyword, score_value in [
                ("can diabetics drink green tea", 100),
                ("can diabetics drink milk", 90),
                ("can diabetics eat sweet potatoes", 80),
                ("diabetic snack recipes", 40),
                ("breakfast ideas for insulin resistance", 8),
            ]
        ]
        with mock.patch.object(blog_autopilot, "_ask_json", return_value=None):
            picks = blog_autopilot.choose_topics(cands, [], 3)
        self.assertEqual(
            [p["candidate"].keyword for p in picks],
            ["breakfast ideas for insulin resistance", "diabetic snack recipes"],
        )

    def test_editor_can_leave_all_slots_empty(self):
        keyword = "diabetic breakfast"
        candidate = Candidate(topic_key(keyword), keyword, [], set(), 0)
        with mock.patch.object(blog_autopilot, "_ask_json", return_value={"picks": []}):
            self.assertEqual(blog_autopilot.choose_topics([candidate], ["Diabetic Breakfast"], 3), [])


class DraftCleanupTest(unittest.TestCase):
    def test_only_known_internal_and_trusted_links_survive(self):
        html = (
            '<p><a href="https://www.glucoforager.com/recipes/egg-muffins-3">egg muffins</a> '
            '<a href="https://www.glucoforager.com/recipes/made-up-9">fake</a> '
            '<a href="https://www.nhs.uk/conditions/type-2-diabetes/">NHS</a> '
            '<a href="https://randomblog.example/post">blog</a></p>'
        )
        out, removed = blog_autopilot.clean_links(
            html, {"https://www.glucoforager.com/recipes/egg-muffins-3"}, check_external=False
        )
        self.assertIn('href="https://www.glucoforager.com/recipes/egg-muffins-3"', out)
        self.assertIn('href="https://www.nhs.uk/conditions/type-2-diabetes/"', out)
        self.assertNotIn("made-up-9", out)
        self.assertNotIn("randomblog", out)
        self.assertEqual(len(removed), 2)

    def test_quality_checks_flag_thin_drafts(self):
        warnings = blog_autopilot.quality_checks({"title": "Rice", "seo_description": "short"}, "<p>tiny</p>", "can diabetics eat rice")
        self.assertTrue(any("Short" in w for w in warnings))
        self.assertTrue(any("Meta description" in w for w in warnings))
        self.assertFalse(any("title" in w for w in warnings))

    def test_drafts_flag_glucose_promises_and_use_topic_specific_actions(self):
        warnings = blog_autopilot.quality_checks(
            {"seo_description": "Breakfast ideas that keep your glucose steady."},
            "<p>Try these options.</p>",
            "breakfast ideas",
        )
        self.assertTrue(any("glucose promises" in warning for warning in warnings))
        self.assertIn("/recipes?meal=breakfast", blog_autopilot._cta_html("quick breakfast ideas"))
        self.assertIn("/download", blog_autopilot._cta_html("7-day meal plan"))


if __name__ == "__main__":
    unittest.main()


@unittest.skipUnless(__import__("os").getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class StuckDraftTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.database import Base, SessionLocal, engine
        from app.models.blog_topic import BlogTopic

        Base.metadata.create_all(engine)
        self.BlogTopic = BlogTopic
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self.addCleanup(self._wipe)
        self._wipe()

    def _wipe(self):
        self.db.rollback()
        self.db.query(self.BlogTopic).filter(self.BlogTopic.keyword.like("stuck-test%")).delete(synchronize_session=False)
        self.db.commit()

    def _topic(self, keyword, status, minutes_ago):
        from datetime import date, datetime, timedelta

        t = self.BlogTopic(keyword=keyword, status=status, week_of=date(2026, 12, 21), updated_at=datetime.utcnow() - timedelta(minutes=minutes_ago))
        self.db.add(t)
        self.db.commit()
        return t

    def test_old_drafting_topics_are_released_recent_ones_kept(self):
        from datetime import timedelta

        from app.services import blog_autopilot

        old = self._topic("stuck-test old", "drafting", 60 * 24)
        fresh = self._topic("stuck-test fresh", "drafting", 2)
        done = self._topic("stuck-test done", "drafted", 60 * 24)
        self.assertEqual(blog_autopilot.release_stuck_drafts(self.db), 1)
        for t in (old, fresh, done):
            self.db.refresh(t)
        self.assertEqual((old.status, fresh.status, done.status), ("failed", "drafting", "drafted"))
        self.assertIn("Write now", old.error)
        # At startup nothing can still be running, so every drafting topic is released.
        self.assertEqual(blog_autopilot.release_stuck_drafts(self.db, older_than=timedelta(0)), 1)
        self.db.refresh(fresh)
        self.assertEqual(fresh.status, "failed")
        # A released topic can be claimed again.
        self.assertIsNotNone(blog_autopilot.claim_topic(self.db, topic_id=old.id))
