from core.base_mailbox import MailboxAccount, create_mailbox
from core.faka98_mailbox import Faka98Mailbox, parse_faka98_pool_rows
from infrastructure.provider_definitions_repository import ProviderDefinitionsRepository
from platforms.chatgpt.protocol_mailbox import _MailboxEmailService


def test_parse_faka98_pool_rows_accepts_outlook_four_columns():
    rows = parse_faka98_pool_rows(
        "\n".join(
            [
                "email----password----client_id----refresh_token",
                "user@outlook.com----mail-pass----client-id-123----refresh-token-456",
                "bad@example.com----missing-token",
            ]
        )
    )

    assert len(rows) == 1
    assert rows[0].email == "user@outlook.com"
    assert rows[0].password == "mail-pass"
    assert rows[0].client_id == "client-id-123"
    assert rows[0].refresh_token == "refresh-token-456"


def test_faka98_get_email_persists_provider_metadata(tmp_path):
    mailbox = Faka98Mailbox(
        pool_text="user@outlook.com----mail-pass----client-id-123----refresh-token-456",
        state_file=str(tmp_path / "state.json"),
    )

    account = mailbox.get_email()

    assert account.email == "user@outlook.com"
    assert account.account_id
    assert account.extra["mailbox_provider_key"] == "faka98_outlook"
    assert account.extra["provider_account"]["provider_name"] == "faka98_outlook"
    assert account.extra["provider_account"]["credentials"]["client_id"] == "client-id-123"
    assert account.extra["provider_resource"]["handle"] == "user@outlook.com"


def test_faka98_release_returns_reserved_mailbox_to_pool(tmp_path):
    mailbox = Faka98Mailbox(
        pool_text="\n".join([
            "user1@outlook.com----pass----client-1----refresh-1",
            "user2@outlook.com----pass----client-2----refresh-2",
        ]),
        state_file=str(tmp_path / "state.json"),
    )

    first = mailbox.get_email()
    second = mailbox.get_email()

    assert first.email == "user1@outlook.com"
    assert second.email == "user2@outlook.com"
    assert mailbox.release(first) is True
    assert mailbox.get_email().email == "user1@outlook.com"


def test_faka98_wait_for_code_reads_98faka_api(monkeypatch, tmp_path):
    calls = []

    class FakeResponse:
        ok = True
        status_code = 200
        text = ""

        def __init__(self, payload):
            self._payload = payload

        def json(self):
            return self._payload

    def fake_post(url, **kwargs):
        calls.append({"url": url, "json": kwargs.get("json")})
        if url.endswith("/api/emails"):
            return FakeResponse(
                {
                    "code": 200,
                    "data": [
                        {
                            "id": "mail-1",
                            "subject": "OpenAI",
                            "body_preview": "Your code is 123456",
                        }
                    ],
                }
            )
        if url.endswith("/api/email-body"):
            return FakeResponse({"code": 200, "body_html": "<b>Your code is 123456</b>"})
        raise AssertionError(f"unexpected url: {url}")

    mailbox = Faka98Mailbox(
        api_url="https://app.98faka.top",
        pool_text="user@outlook.com----mail-pass----client-id-123----refresh-token-456",
        state_file=str(tmp_path / "state.json"),
        allow_reuse=True,
        folders="inbox",
        poll_interval=1,
        fetch_body=True,
    )
    monkeypatch.setattr("core.faka98_mailbox.wait_for_microsoft_verification_code", lambda **_: None)
    monkeypatch.setattr(mailbox._session, "post", fake_post)
    account = MailboxAccount(
        email="user@outlook.com",
        account_id="user@outlook.com",
        extra={
            "provider_account": {
                "credentials": {
                    "email": "user@outlook.com",
                    "password": "mail-pass",
                    "client_id": "client-id-123",
                    "refresh_token": "refresh-token-456",
                }
            }
        },
    )

    assert mailbox.wait_for_code(account, keyword="OpenAI", timeout=2) == "123456"
    assert calls[0]["url"] == "https://app.98faka.top/api/emails"
    assert calls[0]["json"]["folder"] == "inbox"
    assert calls[1]["url"] == "https://app.98faka.top/api/email-body"
    assert calls[1]["json"]["message_id"] == "mail-1"


def test_faka98_wait_for_code_does_not_skip_seen_mail_after_otp_sent_at(monkeypatch, tmp_path):
    class FakeResponse:
        ok = True
        status_code = 200
        text = ""

        def __init__(self, payload):
            self._payload = payload

        def json(self):
            return self._payload

    otp_sent_at = 1783323360.0

    def fake_post(url, **kwargs):
        if url.endswith("/api/emails"):
            return FakeResponse(
                {
                    "code": 200,
                    "data": [
                        {
                            "id": "mail-1",
                            "subject": "你的 ChatGPT 临时验证码",
                            "received_time": "2026-07-06T07:35:30Z",
                            "body_preview": "输入此临时验证码以继续： 654321",
                        }
                    ],
                }
            )
        if url.endswith("/api/email-body"):
            return FakeResponse({"code": 200, "body_html": ""})
        raise AssertionError(f"unexpected url: {url}")

    mailbox = Faka98Mailbox(
        api_url="https://app.98faka.top",
        pool_text="user@outlook.com----mail-pass----client-id-123----refresh-token-456",
        state_file=str(tmp_path / "state.json"),
        allow_reuse=True,
        folders="inbox",
        poll_interval=1,
        fetch_body=True,
    )
    monkeypatch.setattr("core.faka98_mailbox.wait_for_microsoft_verification_code", lambda **_: None)
    monkeypatch.setattr(mailbox._session, "post", fake_post)
    account = MailboxAccount(
        email="user@outlook.com",
        account_id="user@outlook.com",
        extra={
            "provider_account": {
                "credentials": {
                    "email": "user@outlook.com",
                    "password": "mail-pass",
                    "client_id": "client-id-123",
                    "refresh_token": "refresh-token-456",
                }
            }
        },
    )

    assert mailbox.wait_for_code(
        account,
        keyword="",
        timeout=2,
        before_ids={"mail-1"},
        code_pattern=r"(?<!#)(?<!\d)(\d{6})(?!\d)",
        otp_sent_at=otp_sent_at,
    ) == "654321"


def test_protocol_mailbox_email_service_passes_otp_sent_at_to_supported_mailbox():
    class MailboxWithOtpSentAt:
        def __init__(self):
            self.received_otp_sent_at = None

        def get_current_ids(self, account):
            return {"mail-1"}

        def wait_for_code(self, account, keyword="", timeout=120, before_ids=None, code_pattern=None, otp_sent_at=None):
            self.received_otp_sent_at = otp_sent_at
            return "123456"

    account = MailboxAccount(email="user@outlook.com", account_id="mailbox-1")
    mailbox = MailboxWithOtpSentAt()
    service = _MailboxEmailService(mailbox=mailbox, mailbox_account=account, provider="faka98_outlook")
    service.create_email()

    assert service.get_verification_code(timeout=30, otp_sent_at=1783323360.0) == "123456"
    assert mailbox.received_otp_sent_at == 1783323360.0


def test_faka98_provider_definition_and_factory_are_wired(tmp_path):
    ProviderDefinitionsRepository().ensure_seeded()

    definition = ProviderDefinitionsRepository().get_by_key("mailbox", "faka98_outlook")
    mailbox = create_mailbox(
        "faka98_outlook",
        extra={
            "faka98_api_url": "app.98faka.top",
            "faka98_pool_text": "user@outlook.com----mail-pass----client-id-123----refresh-token-456",
            "faka98_state_file": str(tmp_path / "state.json"),
            "faka98_allow_reuse": True,
            "faka98_fetch_body": "",
        },
    )

    assert definition is not None
    assert definition.driver_type == "faka98_outlook"
    assert isinstance(mailbox, Faka98Mailbox)
    assert mailbox.api_url == "https://app.98faka.top"
    assert mailbox.fetch_body is True
    assert mailbox.peek_email() == "user@outlook.com"
