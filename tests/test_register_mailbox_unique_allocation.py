from application.tasks import _force_unique_mailbox_allocation_for_registration
from core.base_mailbox import MailboxAccount
from core.local_ms_mailbox import LocalMicrosoftMailboxPool


def _truthy(value: object) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "on"}


def test_register_task_forces_pool_mailboxes_to_unique_allocation():
    extra = _force_unique_mailbox_allocation_for_registration(
        {
            "local_ms_pool_allow_reuse": "true",
            "nloop_allow_reuse": "true",
            "faka98_allow_reuse": "true",
        }
    )

    assert extra["local_ms_pool_allow_reuse"] == "false"
    assert extra["nloop_allow_reuse"] == "false"
    assert extra["faka98_allow_reuse"] == "false"


def test_forced_unique_local_ms_pool_returns_different_accounts(tmp_path):
    pool_text = "\n".join(
        [
            "user1@outlook.com----pass1----client-id-1----refresh-token-1",
            "user2@outlook.com----pass2----client-id-2----refresh-token-2",
        ]
    )
    extra = _force_unique_mailbox_allocation_for_registration({
        "local_ms_pool_allow_reuse": "true",
    })
    pool = LocalMicrosoftMailboxPool(
        pool_text=pool_text,
        state_file=str(tmp_path / "state.json"),
        allow_reuse=_truthy(extra["local_ms_pool_allow_reuse"]),
    )

    first = pool.get_email()
    second = pool.get_email()

    assert first.email == "user1@outlook.com"
    assert second.email == "user2@outlook.com"


class _ReleaseTrackingMailbox:
    def __init__(self):
        self.released = []

    def release(self, account):
        self.released.append(getattr(account, "email", ""))
        return True


class _Identity:
    def __init__(self, account):
        self.mailbox_account = account


class _PlatformWithMailbox:
    def __init__(self, mailbox, account):
        self.mailbox = mailbox
        self._last_identity = _Identity(account)


def test_unsaved_registration_failure_does_not_release_consumed_mailbox():
    from application.tasks import _release_mailbox_after_unsaved_registration_failure
    from application.tasks import TaskLogger

    mailbox = _ReleaseTrackingMailbox()
    account = MailboxAccount(email="consumed@example.com")
    platform = _PlatformWithMailbox(mailbox, account)
    logger = TaskLogger("task-test")

    _release_mailbox_after_unsaved_registration_failure(platform, mailbox, "验证验证码失败", logger)

    assert mailbox.released == []
