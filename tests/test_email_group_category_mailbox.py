from application.email_groups import EmailGroupsService
from core.base_mailbox import create_mailbox
from core.faka98_mailbox import Faka98Mailbox
from infrastructure.config_repository import ConfigRepository
from infrastructure.provider_definitions_repository import ProviderDefinitionsRepository


def test_email_group_category_mailbox_map_is_allowed_config_key():
    assert "email_group_category_mailbox_map" in ConfigRepository().get_allowed_keys()


def test_faka98_can_use_email_group_category_pool_text(tmp_path):
    ProviderDefinitionsRepository().ensure_seeded()
    result = EmailGroupsService().import_category(
        category="outlook",
        source_text="user@outlook.com----mail-pass----client-id-123----refresh-token-456",
    )
    batch_id = result["batch"]["id"]

    mailbox = create_mailbox(
        "faka98_outlook",
        extra={
            "email_group_batch_id": batch_id,
            "email_group_category": "outlook",
            "faka98_state_file": str(tmp_path / "state.json"),
            "faka98_allow_reuse": True,
        },
    )

    assert isinstance(mailbox, Faka98Mailbox)
    assert mailbox.peek_email() == "user@outlook.com"


def test_registered_success_moves_email_to_success_group():
    service = EmailGroupsService()
    result = service.import_category(
        category="outlook",
        source_text="\n".join([
            "user1@outlook.com----pass1----client-id-1----refresh-token-1",
            "user2@outlook.com----pass2----client-id-2----refresh-token-2",
        ]),
    )
    source_batch_id = result["batch"]["id"]

    moved = service.move_registered_success(
        source_batch_id=source_batch_id,
        category="outlook",
        email="user1@outlook.com",
        account_id=123,
        platform="chatgpt",
        task_id="task-success",
    )

    assert moved["ok"] is True
    assert moved["moved"] is True
    assert moved["from_batch_id"] == source_batch_id
    assert moved["to_batch_id"] != source_batch_id

    source_batch = service.get_batch(batch_id=source_batch_id)["batch"]
    assert source_batch["total_count"] == 1
    assert [item["email"] for item in source_batch["items"]] == ["user2@outlook.com"]

    success_batch = service.get_batch(batch_id=moved["to_batch_id"])["batch"]
    assert success_batch["status"] == "registered_success"
    assert success_batch["total_count"] == 1
    assert success_batch["metadata"]["derived_from"] == "registration_success"
    assert success_batch["metadata"]["parent_group_batch_id"] == source_batch_id
    assert success_batch["metadata"]["exclude_from_registration"] is True
    assert success_batch["items"][0]["email"] == "user1@outlook.com"
    assert success_batch["items"][0]["source_line"] == "user1@outlook.com----pass1----client-id-1----refresh-token-1"

    groups = service.list_liveness_groups(limit=20)["items"]
    source_group = next(item for item in groups if item["batch_id"] == source_batch_id)
    success_group = next(item for item in groups if item["batch_id"] == moved["to_batch_id"])
    assert source_group["registration_eligible"] is True
    assert success_group["registration_eligible"] is False


def test_registered_success_group_accumulates_and_keeps_empty_parent():
    service = EmailGroupsService()
    result = service.import_category(
        category="outlook",
        source_text="user1@outlook.com\nuser2@outlook.com",
    )
    source_batch_id = result["batch"]["id"]

    first = service.move_registered_success(
        source_batch_id=source_batch_id,
        category="outlook",
        email="user1@outlook.com",
    )
    second = service.move_registered_success(
        source_batch_id=source_batch_id,
        category="outlook",
        email="user2@outlook.com",
    )

    assert first["to_batch_id"] == second["to_batch_id"]
    source_batch = service.get_batch(batch_id=source_batch_id)["batch"]
    success_batch = service.get_batch(batch_id=first["to_batch_id"])["batch"]
    assert source_batch["total_count"] == 0
    assert source_batch["items"] == []
    assert success_batch["total_count"] == 2
    assert [item["email"] for item in success_batch["items"]] == ["user1@outlook.com", "user2@outlook.com"]
