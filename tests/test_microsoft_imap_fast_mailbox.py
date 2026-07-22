from __future__ import annotations

import pytest

from core.base_mailbox import MailboxAccount
from core.faka98_mailbox import Faka98Mailbox
from core.local_ms_mailbox import LocalMicrosoftMailboxPool
from core.microsoft_imap_mailbox import MicrosoftMailMessage, _match_code, extract_verification_code


def test_extract_verification_code_prefers_contextual_openai_code():
    text = """
    <style>.color{width:123456px}</style>
    Your ChatGPT verification code is 234-567.
    Footer tracking number 999999.
    """

    assert extract_verification_code(text) == "234567"


def test_microsoft_match_code_ignores_stale_mail_before_otp_send():
    otp_sent_at = 1783323360.0
    messages = [
        MicrosoftMailMessage(
            id="old-code",
            folder="INBOX",
            subject="OpenAI verification code",
            sender="noreply@tm.openai.com",
            recipients=["user@outlook.com"],
            body="Your verification code is 111111",
            received_at=otp_sent_at - 45,
        ),
        MicrosoftMailMessage(
            id="new-code",
            folder="INBOX",
            subject="OpenAI verification code",
            sender="noreply@tm.openai.com",
            recipients=["user@outlook.com"],
            body="Your verification code is 222222",
            received_at=otp_sent_at + 3,
        ),
    ]

    assert _match_code(
        messages,
        target_email="user@outlook.com",
        otp_sent_at=otp_sent_at,
    ) == "222222"


def test_microsoft_match_code_rejects_only_stale_mail_after_resend():
    otp_sent_at = 1783323360.0
    messages = [
        MicrosoftMailMessage(
            id="old-code",
            folder="INBOX",
            subject="OpenAI verification code",
            sender="noreply@tm.openai.com",
            recipients=["user@outlook.com"],
            body="Your verification code is 111111",
            received_at=otp_sent_at - 30,
        ),
    ]

    assert _match_code(
        messages,
        target_email="user@outlook.com",
        otp_sent_at=otp_sent_at,
    ) == ""


def _account() -> MailboxAccount:
    return MailboxAccount(
        email="user@outlook.com",
        account_id="user@outlook.com",
        extra={
            "provider_account": {
                "credentials": {
                    "email": "user@outlook.com",
                    "password": "mail-pass",
                    "client_id": "client-id-123",
                    "refresh_token": "refresh-token-456",
                },
                "metadata": {"source": "gujumpgate_hotmail"},
            }
        },
    )


def test_local_ms_pool_wait_for_code_prefers_microsoft_imap_idle(monkeypatch):
    calls = []

    def fake_wait(**kwargs):
        calls.append(kwargs)
        return "123456"

    monkeypatch.setattr("core.local_ms_mailbox.wait_for_microsoft_verification_code", fake_wait)

    mailbox = LocalMicrosoftMailboxPool(pool_text="user@outlook.com----pass----client-id-123----refresh-token-456")

    assert mailbox.wait_for_code(_account(), timeout=30, otp_sent_at=1783323360.0) == "123456"
    assert calls
    assert calls[0]["email"] == "user@outlook.com"
    assert calls[0]["client_id"] == "client-id-123"
    assert calls[0]["refresh_token"] == "refresh-token-456"
    assert calls[0]["otp_sent_at"] == 1783323360.0


def test_local_ms_pool_falls_back_when_microsoft_imap_idle_misses(monkeypatch):
    monkeypatch.setattr("core.local_ms_mailbox.wait_for_microsoft_verification_code", lambda **_: None)

    mailbox = LocalMicrosoftMailboxPool(pool_text="user@outlook.com----pass----client-id-123----refresh-token-456")
    messages = [
        {
            "id": "m1",
            "subject": "OpenAI verification code",
            "bodyPreview": "Your code is 654321",
            "body": {"content": ""},
        }
    ]
    monkeypatch.setattr(mailbox, "_messages", lambda account: messages)
    monkeypatch.setattr("core.local_ms_mailbox.time.sleep", lambda _seconds: None)

    assert mailbox.wait_for_code(_account(), timeout=1) == "654321"


def test_local_ms_pool_fallback_filters_stale_code_after_otp_send(monkeypatch):
    monkeypatch.setattr("core.local_ms_mailbox.wait_for_microsoft_verification_code", lambda **_: None)

    mailbox = LocalMicrosoftMailboxPool(pool_text="user@outlook.com----pass----client-id-123----refresh-token-456")
    otp_sent_at = 1783323360.0
    messages = [
        {
            "id": "old-code",
            "subject": "OpenAI verification code",
            "bodyPreview": "Your code is 111111",
            "receivedDateTime": "2026-07-06T07:35:20Z",
            "body": {"content": ""},
        },
        {
            "id": "new-code",
            "subject": "OpenAI verification code",
            "bodyPreview": "Your code is 222222",
            "receivedDateTime": "2026-07-06T07:36:04Z",
            "body": {"content": ""},
        },
    ]
    monkeypatch.setattr(mailbox, "_messages", lambda account: messages)
    monkeypatch.setattr("core.local_ms_mailbox.time.sleep", lambda _seconds: None)

    assert mailbox.wait_for_code(_account(), timeout=1, otp_sent_at=otp_sent_at) == "222222"


def test_faka98_wait_for_code_prefers_microsoft_imap_idle(monkeypatch, tmp_path):
    calls = []

    def fake_wait(**kwargs):
        calls.append(kwargs)
        return "222333"

    monkeypatch.setattr("core.faka98_mailbox.wait_for_microsoft_verification_code", fake_wait)

    mailbox = Faka98Mailbox(
        pool_text="user@outlook.com----mail-pass----client-id-123----refresh-token-456",
        state_file=str(tmp_path / "state.json"),
        fetch_body=False,
    )

    assert mailbox.wait_for_code(_account(), timeout=30, otp_sent_at=1783323360.0) == "222333"
    assert calls
    assert calls[0]["email"] == "user@outlook.com"
    assert calls[0]["client_id"] == "client-id-123"
    assert calls[0]["refresh_token"] == "refresh-token-456"
