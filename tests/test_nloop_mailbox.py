from core.nloop_mailbox import NloopMailbox, parse_nloop_pool_rows
from core.base_mailbox import MailboxAccount


def test_parse_nloop_pool_rows_accepts_outlook_hotmail_and_icloud():
    rows = parse_nloop_pool_rows(
        """
        user@outlook.com----pwd----client-id----refresh-token
        hot@HOTMAIL.com----pwd2----client-id2----refresh-token-2
        person@icloud.com
        # ignored
        """
    )

    assert [row.service for row in rows] == ["outlook", "outlook", "icloud"]
    assert rows[0].email == "user@outlook.com"
    assert rows[0].password == "pwd"
    assert rows[0].client_id == "client-id"
    assert rows[0].refresh_token == "refresh-token"
    assert rows[2].email == "person@icloud.com"


def test_nloop_get_email_persists_provider_metadata(tmp_path):
    mailbox = NloopMailbox(
        pool_text="person@icloud.com",
        state_file=str(tmp_path / "state.json"),
        allow_reuse=False,
    )

    account = mailbox.get_email()

    assert account.email == "person@icloud.com"
    assert account.account_id
    assert account.extra["provider_account"]["provider_name"] == "nloop_mailbox"
    assert account.extra["provider_resource"]["handle"] == "person@icloud.com"


def test_nloop_wait_for_code_reads_direct_verification_code(monkeypatch, tmp_path):
    mailbox = NloopMailbox(
        pool_text="person@icloud.com",
        state_file=str(tmp_path / "state.json"),
        allow_reuse=True,
        poll_interval=1,
    )
    account = MailboxAccount(
        email="person@icloud.com",
        account_id="person@icloud.com",
        extra={
            "provider_account": {
                "credentials": {"service": "icloud", "email": "person@icloud.com"}
            }
        },
    )
    monkeypatch.setattr(
        mailbox,
        "_messages",
        lambda _account: [{"id": "mail-1", "verificationCode": "123456"}],
    )

    assert mailbox.wait_for_code(account, timeout=2) == "123456"


def test_nloop_wait_for_code_filters_stale_direct_code_after_otp_send(monkeypatch, tmp_path):
    mailbox = NloopMailbox(
        pool_text="person@icloud.com",
        state_file=str(tmp_path / "state.json"),
        allow_reuse=True,
        poll_interval=1,
    )
    account = MailboxAccount(
        email="person@icloud.com",
        account_id="person@icloud.com",
        extra={
            "provider_account": {
                "credentials": {"service": "icloud", "email": "person@icloud.com"}
            }
        },
    )
    otp_sent_at = 1783323360.0
    monkeypatch.setattr(
        mailbox,
        "_messages",
        lambda _account: [
            {
                "id": "old-code",
                "receivedAt": "2026-07-06T07:35:30Z",
                "verificationCode": "111111",
            },
            {
                "id": "new-code",
                "receivedAt": "2026-07-06T07:36:03Z",
                "verificationCode": "222222",
            },
        ],
    )

    assert mailbox.wait_for_code(account, timeout=2, otp_sent_at=otp_sent_at) == "222222"
