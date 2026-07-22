from infrastructure.provider_definitions_repository import ProviderDefinitionsRepository
from infrastructure.provider_settings_repository import ProviderSettingsRepository
from application.mailbox_liveness import MailboxLivenessService


def _seed_local_ms_pool(text: str):
    ProviderDefinitionsRepository().ensure_seeded()
    repo = ProviderSettingsRepository()
    definition = ProviderDefinitionsRepository().get_by_key("mailbox", "local_ms_pool")
    return repo.save(
        setting_id=None,
        provider_type="mailbox",
        provider_key="local_ms_pool",
        display_name=definition.label,
        auth_mode=definition.default_auth_mode,
        enabled=True,
        is_default=True,
        config={},
        auth={"local_ms_pool_text": text},
        metadata={},
    )


def test_mailbox_liveness_pool_summary_reads_local_ms_settings():
    _seed_local_ms_pool(
        "\n".join(
            [
                "user1@outlook.com----pass1----client-id-1----refresh-token-1",
                "user2@hotmail.com----pass2----client-id-2----refresh-token-2",
            ]
        )
    )

    summary = MailboxLivenessService().pool_summary()

    assert summary["total"] == 2
    assert summary["graph_ready"] == 2
    assert summary["entries"][0]["email"] == "user1@outlook.com"
    assert summary["entries"][0]["method"] == "graph"


def test_mailbox_liveness_delete_pool_entry_updates_local_ms_settings():
    _seed_local_ms_pool(
        "\n".join(
            [
                "user1@outlook.com----pass1----client-id-1----refresh-token-1",
                "user2@hotmail.com----pass2----client-id-2----refresh-token-2",
            ]
        )
    )

    result = MailboxLivenessService().delete_pool_entry(email="USER1@outlook.com")

    assert result["deleted"] == 1
    assert result["total"] == 1
    summary = MailboxLivenessService().pool_summary()
    assert [entry["email"] for entry in summary["entries"]] == ["user2@hotmail.com"]


def test_mailbox_liveness_clear_pool_updates_local_ms_settings():
    _seed_local_ms_pool(
        "\n".join(
            [
                "user1@outlook.com----pass1----client-id-1----refresh-token-1",
                "user2@hotmail.com----pass2----client-id-2----refresh-token-2",
            ]
        )
    )

    result = MailboxLivenessService().clear_pool()

    assert result["deleted"] == 2
    assert result["total"] == 0


def test_mailbox_liveness_post_delete_pool_entry_route(client):
    _seed_local_ms_pool(
        "\n".join(
            [
                "user1@outlook.com----pass1----client-id-1----refresh-token-1",
                "user2@hotmail.com----pass2----client-id-2----refresh-token-2",
            ]
        )
    )

    response = client.post("/api/mailbox-liveness/pool-entry", json={"email": "user1@outlook.com"})

    assert response.status_code == 200
    assert response.json()["deleted"] == 1
    summary = MailboxLivenessService().pool_summary()
    assert [entry["email"] for entry in summary["entries"]] == ["user2@hotmail.com"]


def test_mailbox_liveness_post_clear_pool_route(client):
    _seed_local_ms_pool(
        "\n".join(
            [
                "user1@outlook.com----pass1----client-id-1----refresh-token-1",
                "user2@hotmail.com----pass2----client-id-2----refresh-token-2",
            ]
        )
    )

    response = client.post("/api/mailbox-liveness/pool")

    assert response.status_code == 200
    assert response.json()["deleted"] == 2


def test_mailbox_liveness_check_validates_graph_token_and_messages(monkeypatch):
    _seed_local_ms_pool("user1@outlook.com----pass1----client-id-1----refresh-token-1")
    calls = {"post": 0, "get": 0}

    class FakeResponse:
        status_code = 200
        text = "{}"

        def __init__(self, payload):
            self._payload = payload

        def json(self):
            return self._payload

    def fake_post(url, data, proxies=None, timeout=None):
        calls["post"] += 1
        assert data["client_id"] == "client-id-1"
        assert data["refresh_token"] == "refresh-token-1"
        return FakeResponse({"access_token": "access-token-ok"})

    def fake_get(url, headers=None, params=None, proxies=None, timeout=None):
        calls["get"] += 1
        assert headers["authorization"] == "Bearer access-token-ok"
        return FakeResponse({"value": [{"id": "m1", "subject": "hello"}]})

    monkeypatch.setattr("core.local_ms_mailbox.requests.post", fake_post)
    monkeypatch.setattr("core.local_ms_mailbox.requests.get", fake_get)

    result = MailboxLivenessService().check(limit=10, concurrency=2, read_messages=True)

    assert result["checked"] == 1
    assert result["alive"] == 1
    assert result["dead"] == 0
    assert result["results"][0]["status"] == "alive"
    assert result["results"][0]["method"] == "graph"
    assert "读信成功" in result["results"][0]["message"]
    assert calls == {"post": 1, "get": 1}
