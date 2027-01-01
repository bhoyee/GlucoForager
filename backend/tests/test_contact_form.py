"""Contact form spam protection: honeypot, signed timing token, content checks, limits."""

import time
import unittest
from unittest import mock


class ContactFormTest(unittest.TestCase):
    def setUp(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient

        from app.api.endpoints import contact

        self.contact = contact
        contact.cache.memory_cache.clear()
        contact.cache.client = None
        api = FastAPI()
        api.include_router(contact.router, prefix="/api")
        self.client = TestClient(api)
        patcher = mock.patch.object(contact, "send_contact_form_email")
        self.send = patcher.start()
        self.addCleanup(patcher.stop)

    def _post(self, age=10, **overrides):
        body = {
            "name": "Sam Lee",
            "email": "sam@example.com",
            "subject": "support",
            "message": "Hello, I can't find the barcode scanner in the app.",
            "website": "",
            "token": self.contact.make_token(time.time() - age),
        }
        body.update(overrides)
        return self.client.post("/api/contact", json=body)

    def test_token_endpoint_returns_a_valid_token(self):
        token = self.client.get("/api/contact/token").json()["token"]
        self.assertIsNotNone(self.contact.token_age(token))

    def test_real_message_is_sent(self):
        r = self._post()
        self.assertEqual(r.status_code, 200)
        self.send.assert_called_once()

    def test_bots_are_dropped_quietly(self):
        for kwargs in ({"website": "http://spam.example"}, {"token": None}, {"token": "123.forged"}, {"age": 1}):
            r = self._post(**kwargs)
            self.assertEqual(r.status_code, 200, kwargs)
        self.send.assert_not_called()

    def test_expired_form_asks_to_refresh(self):
        r = self._post(age=3 * 60 * 60)
        self.assertEqual(r.status_code, 400)
        self.assertIn("refresh", r.json()["detail"])

    def test_link_spam_and_markup_are_rejected(self):
        cases = [
            {"message": "Buy now http://a.com http://b.com http://c.com cheap"},
            {"message": "Great site <a href='http://x.com'>click</a> thanks"},
            {"name": "www.spam.example"},
            {"message": "hi"},
        ]
        for kwargs in cases:
            self.assertEqual(self._post(**kwargs).status_code, 422, kwargs)
        self.send.assert_not_called()

    def test_per_email_limit(self):
        codes = [self._post().status_code for _ in range(4)]
        self.assertEqual(codes, [200, 200, 200, 429])


if __name__ == "__main__":
    unittest.main()
