import io
import unittest
import zipfile
from datetime import date
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.endpoints.admin_blog_autopilot import DraftScheduleRequest, autopilot_overview, update_draft_schedule
from app.models.app_setting import AppSetting
from app.models.blog_post import BlogPost
from app.models.blog_topic import BlogTopic
from app.services import blog_autopilot, blog_search_console
from app.services.blog_keyword_research import Candidate, topic_key


def make_export(host="www.glucoforager.com"):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(
            "Queries.csv",
            "Top queries,Clicks,Impressions,CTR,Position\n"
            "breakfast ideas for insulin resistance,8,267,3%,6.72\n"
            "can diabetics drink milk,3,300,1%,7\n"
            "how many carbs in a banana for diabetics,3,300,1%,7\n"
            "7-day diet plan for diabetic patients,17,2554,0.67%,8.29\n",
        )
        archive.writestr(
            "Pages.csv",
            f"Top pages,Clicks,Impressions,CTR,Position\nhttps://{host}/blog/breakfast,386,59308,0.65%,6.43\n",
        )
    return data.getvalue()


class SearchConsoleTest(unittest.TestCase):
    def test_export_drives_planning_without_duplicate_or_generic_topics(self):
        report = blog_search_console.read_export(make_export(), "https://www.glucoforager.com")
        recipe = Candidate("snack recipe", "diabetic snack recipes", [], set(), 0, score=99)
        candidates = blog_autopilot.add_search_console_candidates(
            [recipe], report, [topic_key("7-day diet plan for diabetic patients")],
        )
        with patch.object(blog_autopilot, "_ask_json", return_value=None):
            picks = blog_autopilot.choose_topics(candidates, [], 3)
        self.assertEqual(
            [pick["candidate"].keyword for pick in picks],
            ["breakfast ideas for insulin resistance", "diabetic snack recipes"],
        )
        self.assertEqual(picks[0]["candidate"].signals()["search_console"]["impressions"], 267)
        self.assertEqual(blog_search_console.refresh_opportunities(report)[0]["clicks"], 386)

    def test_rejects_export_from_another_site(self):
        with self.assertRaises(ValueError):
            blog_search_console.read_export(make_export("example.com"), "https://www.glucoforager.com")

    def test_overview_paginates_stably_and_reports_drafts_on_other_pages(self):
        engine = create_engine("sqlite://")
        for table in (AppSetting.__table__, BlogPost.__table__, BlogTopic.__table__):
            table.create(engine)
        with Session(engine) as db:
            db.add_all(
                BlogTopic(
                    id=i,
                    keyword=f"topic {i}",
                    week_of=date(2026, 12, 7),
                    status="drafting" if i == 1 else "reserve",
                )
                for i in range(1, 26)
            )
            db.commit()
            report = blog_search_console.read_export(make_export(), "https://www.glucoforager.com")
            blog_search_console.save_export(db, report)
            update_draft_schedule(DraftScheduleRequest(enabled=True), db=db)
            first = autopilot_overview(page=1, db=db)
            second = autopilot_overview(page=2, db=db)
            last = autopilot_overview(page=99, db=db)
            self.assertTrue(first["drafting"])
            self.assertTrue(first["daily_drafts"])
            self.assertEqual(first["search_console"]["query_count"], 4)
            self.assertEqual(last["page"], 3)
            self.assertEqual(
                [topic["id"] for result in (first, second, last) for topic in result["topics"]],
                list(range(25, 0, -1)),
            )
