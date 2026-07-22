from core.base_mailbox import BaseMailbox, MailboxAccount, create_mailbox
from infrastructure.provider_definitions_repository import ProviderDefinitionsRepository
from infrastructure.provider_settings_repository import ProviderSettingsRepository


class FakeMailbox(BaseMailbox):
    def __init__(self, name: str):
        self.name = name

    def get_email(self) -> MailboxAccount:
        return MailboxAccount(email=f"{self.name}@example.com")

    def wait_for_code(self, account: MailboxAccount, keyword: str = "", timeout: int = 120, before_ids: set = None, code_pattern: str = None) -> str:
        return "123456"

    def get_current_ids(self, account: MailboxAccount) -> set:
        return set()


def _save_fake_provider(key: str, *, is_default: bool = False):
    definitions = ProviderDefinitionsRepository()
    settings = ProviderSettingsRepository()
    definitions.save(
        definition_id=None,
        provider_type="mailbox",
        provider_key=key,
        label=key,
        description="fake",
        driver_type="fake_mailbox",
        enabled=True,
        default_auth_mode="",
        metadata={},
    )
    return settings.save(
        setting_id=None,
        provider_type="mailbox",
        provider_key=key,
        display_name=key,
        auth_mode="",
        enabled=True,
        is_default=is_default,
        config={},
        auth={},
        metadata={},
    )


def test_create_mailbox_can_restrict_to_selected_fallbacks(monkeypatch):
    import core.base_mailbox as base_mailbox

    created: list[str] = []

    def fake_factory(extra, proxy):
        # provider key is passed via resolved runtime settings only for this test.
        name = str(extra.get("_provider_name") or f"fake{len(created) + 1}")
        created.append(name)
        return FakeMailbox(name)

    monkeypatch.setitem(base_mailbox.MAILBOX_FACTORY_REGISTRY, "fake_mailbox", fake_factory)
    _save_fake_provider("mailbox_a", is_default=True)
    _save_fake_provider("mailbox_b")
    _save_fake_provider("mailbox_c")

    mailbox = create_mailbox(
        "mailbox_a",
        extra={
            "mail_provider_fallbacks": ["mailbox_b"],
            "mail_provider_only_selected": True,
        },
    )

    assert [key for key, _ in mailbox.providers] == ["mailbox_a", "mailbox_b"]
