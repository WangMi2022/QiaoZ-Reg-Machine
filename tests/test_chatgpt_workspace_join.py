import base64
import json
from pathlib import Path
from types import SimpleNamespace

from core.base_mailbox import _extract_verification_link
from platforms.chatgpt.workspace_join import (
    DEFAULT_WORKSPACE_IDS,
    open_workspace_invite_in_browser,
    parse_workspace_ids,
    run_workspace_join_browser_protocol_flow,
    run_workspace_join_protocol_flow,
    run_workspace_join_flow,
)


def _jwt(payload: dict) -> str:
    def enc(value: dict) -> str:
        raw = json.dumps(value, separators=(",", ":")).encode("utf-8")
        return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")

    return f"{enc({'alg': 'none', 'typ': 'JWT'})}.{enc(payload)}."


def test_parse_workspace_ids_uses_default_when_blank():
    assert parse_workspace_ids("") == [DEFAULT_WORKSPACE_IDS]


def test_parse_workspace_ids_accepts_commas_and_lines():
    assert parse_workspace_ids(" one,\ntwo \n\n three ") == ["one", "two", "three"]


def test_extract_verification_link_accepts_chatgpt_workspace_invite():
    html = """
    <a href="https://chatgpt.com/k12-invite?inv_ws_name=w&amp;wId=d1869eec-4d2d-4fce-967f-a1a6b906d51e&amp;aiId=abc">
      Join workspace
    </a>
    """

    assert _extract_verification_link(html, "k12-invite") == (
        "https://chatgpt.com/k12-invite?inv_ws_name=w"
        "&wId=d1869eec-4d2d-4fce-967f-a1a6b906d51e&aiId=abc"
    )


def test_open_workspace_invite_requires_clicking_invite_button():
    class FakePage:
        def __init__(self):
            self.url = ""

        def goto(self, url, **_kwargs):
            self.url = url

        def wait_for_timeout(self, _ms):
            return None

        def evaluate(self, _script):
            return {"clicked": False, "text": "", "url": self.url}

    result = open_workspace_invite_in_browser(
        FakePage(),
        "https://chatgpt.com/k12-invite?wId=workspace-1&aiId=invite-1",
    )

    assert result["ok"] is False
    assert result["clicked"] is False
    assert "invite" in result["error"]


def test_open_workspace_invite_recognizes_go_to_teachers_button():
    button_text = "\u8f6c\u81f3 ChatGPT for Teachers"

    class FakePage:
        def __init__(self):
            self.url = ""

        def goto(self, url, **_kwargs):
            self.url = url

        def wait_for_timeout(self, _ms):
            return None

        def evaluate(self, script):
            clicked = "\u8f6c\u81f3\\s*ChatGPT\\s*for\\s*Teachers" in script
            return {
                "clicked": clicked,
                "text": button_text if clicked else "",
                "url": self.url,
            }

    result = open_workspace_invite_in_browser(
        FakePage(),
        "https://chatgpt.com/k12-invite?wId=workspace-1&aiId=invite-1",
    )

    assert result["ok"] is True
    assert result["clicked"] is True
    assert result["clicked_text"] == button_text


def test_open_workspace_invite_waits_for_late_invite_button():
    class FakePage:
        def __init__(self):
            self.url = ""
            self.evaluate_calls = 0

        def goto(self, url, **_kwargs):
            self.url = url

        def wait_for_timeout(self, _ms):
            return None

        def evaluate(self, _script):
            self.evaluate_calls += 1
            if self.evaluate_calls < 3:
                return {"clicked": False, "text": "", "url": self.url}
            return {
                "clicked": True,
                "text": "转至 ChatGPT for Teachers",
                "url": self.url,
            }

    page = FakePage()
    result = open_workspace_invite_in_browser(
        page,
        "https://chatgpt.com/k12-invite?wId=workspace-1&aiId=invite-1",
    )

    assert result["ok"] is True
    assert result["clicked"] is True
    assert page.evaluate_calls == 3


def test_workspace_join_flow_exports_cpa_and_returns_workspace_credentials(monkeypatch, tmp_path):
    import platforms.chatgpt.workspace_join as workspace_join

    class FakeMailbox:
        def get_current_ids(self, _account):
            return set()

        def wait_for_link(self, *_args, **_kwargs):
            return "https://chatgpt.com/k12-invite?wId=workspace-1&aiId=invite-1"

    monkeypatch.setattr(
        workspace_join,
        "request_workspace_join_in_browser",
        lambda *_args, **_kwargs: [{"ok": True, "workspace_id": "workspace-1"}],
    )
    monkeypatch.setattr(
        workspace_join,
        "open_workspace_invite_in_browser",
        lambda *_args, **_kwargs: {"ok": True, "clicked": True},
    )
    monkeypatch.setattr(
        workspace_join,
        "export_workspace_cpa_session_from_browser",
        lambda *_args, **_kwargs: {
            "ok": True,
            "path": str(tmp_path / "member.json"),
            "email": "member@example.com",
            "account_id": "workspace-account",
            "expired": "2026-07-01T00:00:00Z",
            "access_token": "workspace-access",
            "refresh_token": "",
            "id_token": "workspace-id",
            "session_token": "workspace-session",
        },
        raising=False,
    )

    result = run_workspace_join_flow(
        object(),
        {"access_token": "registration-access"},
        mailbox=FakeMailbox(),
        mailbox_account=object(),
        config={
            "workspace_ids": "workspace-1",
            "accept_invite": True,
            "export_cpa_json": True,
            "cpa_output_dir": str(tmp_path),
        },
    )

    assert result["access_token"] == "workspace-access"
    assert result["id_token"] == "workspace-id"
    assert result["session_token"] == "workspace-session"
    assert result["account_id"] == "workspace-account"
    assert result["workspace_join"]["cpa_export"]["path"].endswith("member.json")


def test_workspace_join_flow_fails_when_cpa_export_fails(monkeypatch, tmp_path):
    import platforms.chatgpt.workspace_join as workspace_join

    class FakeMailbox:
        def get_current_ids(self, _account):
            return set()

        def wait_for_link(self, *_args, **_kwargs):
            return "https://chatgpt.com/k12-invite?wId=workspace-1&aiId=invite-1"

    logs: list[str] = []
    monkeypatch.setattr(
        workspace_join,
        "request_workspace_join_in_browser",
        lambda *_args, **_kwargs: [{"ok": True, "workspace_id": "workspace-1"}],
    )
    monkeypatch.setattr(
        workspace_join,
        "open_workspace_invite_in_browser",
        lambda *_args, **_kwargs: {"ok": True, "clicked": True},
    )

    def fail_export(*_args, **_kwargs):
        raise RuntimeError("workspace switch failed")

    monkeypatch.setattr(
        workspace_join,
        "export_workspace_cpa_session_from_browser",
        fail_export,
        raising=False,
    )

    result = run_workspace_join_flow(
        object(),
        {"access_token": "registration-access"},
        mailbox=FakeMailbox(),
        mailbox_account=object(),
        config={
            "workspace_ids": "workspace-1",
            "accept_invite": True,
            "export_cpa_json": True,
            "cpa_output_dir": str(tmp_path),
        },
        log=logs.append,
    )

    assert result["workspace_join"]["ok"] is False
    assert result["workspace_join"]["error"] == (
        "session export failed: workspace switch failed"
    )
    assert result["workspace_join"]["cpa_export"] == {
        "ok": False,
        "error": "workspace switch failed",
    }
    assert any("session export failed" in item for item in logs)


def test_workspace_join_protocol_flow_requests_accepts_exchanges_and_exports(tmp_path):
    member_token = _jwt(
        {
            "exp": 1_700_086_400,
            "https://api.openai.com/auth": {"chatgpt_account_id": "member-account"},
            "https://api.openai.com/profile": {"email": "member@example.com"},
        }
    )
    workspace_token = _jwt(
        {
            "exp": 1_700_086_400,
            "client_id": "client-1",
            "https://api.openai.com/auth": {
                "chatgpt_account_id": "workspace-1",
                "chatgpt_user_id": "user-1",
                "chatgpt_plan_type": "workspace",
            },
            "https://api.openai.com/profile": {"email": "member@example.com"},
        }
    )

    class FakeResponse:
        def __init__(self, status_code=200, payload=None, text=""):
            self.status_code = status_code
            self._payload = payload if payload is not None else {}
            self.text = text if text else json.dumps(self._payload)

        def json(self):
            return self._payload

    class FakeCookies:
        def __init__(self):
            self.jar = [
                SimpleNamespace(name="__Secure-next-auth.session-token", value="session-cookie"),
                SimpleNamespace(name="_account", value="member-account"),
            ]

        def get(self, name, default=""):
            for cookie in self.jar:
                if cookie.name == name:
                    return cookie.value
            return default

    class FakeSession:
        def __init__(self):
            self.cookies = FakeCookies()
            self.posts = []
            self.gets = []

        def post(self, url, **kwargs):
            self.posts.append((url, kwargs))
            return FakeResponse(200, {"ok": True})

        def get(self, url, **kwargs):
            self.gets.append((url, kwargs))
            if "/backend-api/accounts/check/" in url:
                return FakeResponse(200, {"accounts": {"workspace-1": {"account_id": "workspace-1"}}})
            if "exchange_workspace_token=true" in url:
                return FakeResponse(200, {
                    "accessToken": workspace_token,
                    "sessionToken": "session-cookie",
                    # Real ChatGPT responses may still describe the personal
                    # account here; the flow must normalise it to the token
                    # account before CPA export.
                    "account": {"id": "member-account", "planType": "free"},
                })
            raise AssertionError(f"unexpected GET {url}")

    session = FakeSession()
    result = run_workspace_join_protocol_flow(
        session,
        {"access_token": member_token, "sessionToken": "session-cookie"},
        config={
            "workspace_ids": "workspace-1",
            "route": "request",
            "accept_invite": True,
            "export_cpa_json": True,
            "export_sub2api_json": True,
            "cpa_output_dir": str(tmp_path),
        },
    )

    assert result["workspace_join"]["ok"] is True
    assert result["workspace_id"] == "workspace-1"
    assert result["account_id"] == "workspace-1"
    assert result["access_token"] == workspace_token
    assert result["session_token"] == "session-cookie"
    assert result["workspace_join"]["exchange_mode"] == "exchange_workspace_token"
    assert any("/invites/request" in url for url, _ in session.posts)
    assert any("/invites/accept" in url for url, _ in session.posts)
    assert not any("auth.openai.com/api/accounts/workspace/select" in url for url, _ in session.posts)
    assert any("exchange_workspace_token=true" in url for url, _ in session.gets)
    cpa_export = result["workspace_join"]["cpa_export"]
    assert cpa_export["cpa_path"].endswith(".json")
    assert cpa_export["sub2api_path"].endswith("_sub2api.json")
    saved = json.loads(Path(cpa_export["cpa_path"]).read_text(encoding="utf-8"))
    assert saved["account_id"] == "workspace-1"


def test_workspace_join_browser_protocol_flow_requests_switches_and_exports(monkeypatch, tmp_path):
    import platforms.chatgpt.workspace_join as workspace_join

    member_token = _jwt(
        {
            "exp": 1_700_086_400,
            "https://api.openai.com/auth": {"chatgpt_account_id": "member-account"},
            "https://api.openai.com/profile": {"email": "member@example.com"},
        }
    )
    workspace_token = _jwt(
        {
            "exp": 1_700_086_400,
            "client_id": "client-1",
            "https://api.openai.com/auth": {
                "chatgpt_account_id": "workspace-1",
                "chatgpt_user_id": "user-1",
                "chatgpt_plan_type": "workspace",
            },
            "https://api.openai.com/profile": {"email": "member@example.com"},
        }
    )
    calls = []

    def fake_request(page, **kwargs):
        calls.append(("request", page, kwargs))
        return [{"ok": True, "action_ok": True, "workspace_id": "workspace-1"}]

    def fake_switch(page, session_info, **kwargs):
        calls.append(("switch", page, kwargs))
        assert session_info["access_token"] == member_token
        return {
            "accessToken": workspace_token,
            "sessionToken": "session-cookie",
            "workspace_id": "workspace-1",
        }

    monkeypatch.setattr(workspace_join, "request_workspace_join_actions_in_browser", fake_request)
    monkeypatch.setattr(workspace_join, "switch_workspace_session_in_browser", fake_switch)

    result = run_workspace_join_browser_protocol_flow(
        object(),
        {"access_token": member_token, "sessionToken": "member-session"},
        config={
            "workspace_ids": "workspace-1",
            "route": "request",
            "accept_invite": True,
            "export_cpa_json": True,
            "export_sub2api_json": True,
            "cpa_output_dir": str(tmp_path),
        },
    )

    assert result["workspace_join"]["ok"] is True
    assert result["workspace_join"]["mode"] == "browser_protocol"
    assert result["workspace_id"] == "workspace-1"
    assert result["account_id"] == "workspace-1"
    assert result["access_token"] == workspace_token
    assert [item[0] for item in calls] == ["request", "switch"]
    cpa_export = result["workspace_join"]["cpa_export"]
    assert cpa_export["cpa_path"].endswith(".json")
    assert cpa_export["sub2api_path"].endswith("_sub2api.json")
