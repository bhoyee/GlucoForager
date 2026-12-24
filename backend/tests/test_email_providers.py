"""Marketing emails go through Brevo when it's set up; sign-in and account emails stay on Resend."""

import unittest
from unittest import mock


class _Response:
    def __init__(self, status, body=None):
        self.status_code = status
        self._body = body or {}
        self.text = str(self._body)

    def json(self):
        return self._body


class _Client:
    def __init__(self, response, calls):
        self.response, self.calls = response, calls

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def post(self, url, json=None, headers=None):
        self.calls.append((url, json, headers))
        return self.response


def _patch_http(email_service, response):
    calls = []
    patcher = mock.patch.object(email_service.httpx, "Client", lambda **kw: _Client(response, calls))
    return patcher, calls


class EmailProviderTest(unittest.TestCase):
    def setUp(self):
        from app.services import email_service

        self.es = email_service
        self.settings = mock.patch.multiple(
            email_service.settings,
            brevo_api_key="brevo-key",
            resend_api_key="resend-key",
            marketing_from_address="news@glucoforager.com",
            smtp_from_address="hello@glucoforager.com",
            smtp_from_name="GlucoForager",
        )
        self.settings.start()
        self.addCleanup(self.settings.stop)

    def test_campaign_email_goes_through_brevo(self):
        patcher, calls = _patch_http(self.es, _Response(201, {"messageId": "<m1@brevo>"}))
        with patcher:
            result = self.es.send_newsletter_email("a@example.com", "Hi", "<p>x</p>", delivery_id=5)
        self.assertEqual(result, "<m1@brevo>")
        url, payload, headers = calls[0]
        self.assertEqual(url, self.es.BREVO_API_URL)
        self.assertEqual(headers["api-key"], "brevo-key")
        self.assertEqual(payload["sender"]["email"], "news@glucoforager.com")
        self.assertEqual(payload["to"], [{"email": "a@example.com"}])
        self.assertIn("/api/e/o/5/", payload["htmlContent"])  # own open tracking still added

    def test_brevo_limit_keeps_email_queued_and_never_uses_resend(self):
        patcher, calls = _patch_http(self.es, _Response(402, {"code": "not_enough_credits"}))
        with patcher, self.assertRaises(self.es.EmailLimitReached):
            self.es.send_newsletter_email("a@example.com", "Hi", "<p>x</p>", delivery_id=5)
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][0], self.es.BREVO_API_URL)

    def test_comeback_email_goes_through_brevo(self):
        patcher, calls = _patch_http(self.es, _Response(201, {"messageId": "m2"}))
        with patcher:
            self.es.send_comeback_email("a@example.com", 1, subject="s", heading="h", body_html="<p>b</p>")
        self.assertEqual(calls[0][0], self.es.BREVO_API_URL)

    def test_password_code_stays_on_resend(self):
        patcher, calls = _patch_http(self.es, _Response(200, {"id": "r1"}))
        with patcher:
            self.es.send_password_reset_code("a@example.com", "123456")
        self.assertEqual(calls[0][0], self.es.RESEND_API_URL)
        self.assertEqual(calls[0][1]["from"], "GlucoForager <hello@glucoforager.com>")

    def test_without_brevo_marketing_uses_resend_as_before(self):
        with mock.patch.object(self.es.settings, "brevo_api_key", None):
            patcher, calls = _patch_http(self.es, _Response(200, {"id": "r2"}))
            with patcher:
                result = self.es.send_newsletter_email("a@example.com", "Hi", "<p>x</p>", delivery_id=5)
        self.assertEqual(result, "r2")
        self.assertEqual(calls[0][0], self.es.RESEND_API_URL)


if __name__ == "__main__":
    unittest.main()
