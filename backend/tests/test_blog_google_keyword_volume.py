import json
import unittest
from unittest.mock import patch

import httpx

from app.services import blog_autopilot, google_keyword_volume
from app.services.blog_keyword_research import Candidate


class GoogleKeywordVolumeTest(unittest.TestCase):
    def test_uses_google_search_and_keeps_us_and_uk_estimates_separate(self):
        requests = []

        def handler(request):
            requests.append(request)
            if request.url.host == "oauth2.googleapis.com":
                return httpx.Response(200, json={"access_token": "test-token"})
            self.assertEqual(request.headers["authorization"], "Bearer test-token")
            self.assertNotIn("developer-token", request.headers)
            self.assertEqual(request.headers["login-customer-id"], "2345678901")
            payload = json.loads(request.content)
            self.assertEqual(payload["keywordPlanNetwork"], "GOOGLE_SEARCH")
            us = payload["geoTargetConstants"] == ["geoTargetConstants/2840"]
            if not us:
                self.assertEqual(payload["geoTargetConstants"], ["geoTargetConstants/2826"])
            return httpx.Response(200, json={"results": [{
                "text": "diabetic breakfast recipes",
                "closeVariants": ["diabetic breakfast recipe"],
                "keywordMetrics": {"avgMonthlySearches": "1200" if us else "300"},
            }]})

        with patch.multiple(
            google_keyword_volume.settings,
            google_ads_customer_id="123-456-7890",
            google_ads_login_customer_id="234-567-8901",
            google_ads_client_id="test-client",
            google_ads_client_secret="test-secret",
            google_ads_refresh_token="test-refresh",
            google_ads_api_version="v26",
        ), httpx.Client(transport=httpx.MockTransport(handler)) as client:
            actual = google_keyword_volume.keyword_volume(client, ["diabetic breakfast recipe"])
        self.assertEqual(actual, {"diabetic breakfast recipe": {"US": 1200, "UK": 300}})
        self.assertEqual(len(requests), 3)
        self.assertEqual(
            requests[1].url.path,
            "/v26/customers/1234567890:generateKeywordHistoricalMetrics",
        )

    def test_google_volume_breaks_ties_before_bing_score(self):
        google = Candidate("breakfast", "quick diabetic breakfast", [], set(), 0, score=3,
                           google_monthly_searches={"US": 1000})
        bing = Candidate("dinner", "easy diabetic dinner", [], set(), 0, score=99)
        with patch.object(blog_autopilot, "_ask_json", return_value=None):
            picks = blog_autopilot.choose_topics([bing, google], [], 2)
        self.assertIs(picks[0]["candidate"], google)
