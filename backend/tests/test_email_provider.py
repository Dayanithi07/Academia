import asyncio

from app.core.config import settings
from app.services import email_service


class FakeSMTP:
    sent: list = []
    fail = False
    calls: list = []

    def __init__(self, host, port, timeout=None):
        self.calls.append(("init", host, port, timeout))

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def starttls(self):
        self.calls.append(("starttls",))

    def login(self, u, p):
        self.calls.append(("login", u))

    def send_message(self, msg):
        if self.fail:
            raise OSError("boom")
        self.sent.append(msg)


def _setup(monkeypatch):
    FakeSMTP.sent, FakeSMTP.calls, FakeSMTP.fail = [], [], False
    monkeypatch.setattr(email_service.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "smtp")
    monkeypatch.setattr(settings, "SMTP_USERNAME", "me@example.com")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "pw")
    monkeypatch.setattr(settings, "SMTP_FROM", "Academia <me@example.com>")


def test_smtp_send(monkeypatch):
    _setup(monkeypatch)
    asyncio.run(email_service.send_email("a@b.com", "Hi", "<p>x</p>"))
    assert len(FakeSMTP.sent) == 1
    assert FakeSMTP.sent[0]["To"] == "a@b.com"
    assert ("starttls",) in FakeSMTP.calls and ("login", "me@example.com") in FakeSMTP.calls


def test_smtp_failure_does_not_raise_or_log_secrets(monkeypatch, caplog):
    _setup(monkeypatch)
    FakeSMTP.fail = True
    asyncio.run(email_service.send_email("a@b.com", "Hi", "<p>secretbody</p>"))
    assert "pw" not in caplog.text and "secretbody" not in caplog.text


def test_resend_default_without_key_is_noop(monkeypatch):
    _setup(monkeypatch)
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "resend")
    monkeypatch.setattr(settings, "RESEND_API_KEY", "")
    asyncio.run(email_service.send_email("a@b.com", "Hi", "x"))
    assert FakeSMTP.sent == []
