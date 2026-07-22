from __future__ import annotations

from types import SimpleNamespace

from platforms.chatgpt.constants import CHATGPT_APP
from platforms.chatgpt.register import (
    OAI_CLIENT_AUTH_SESSION_COOKIE,
    RegistrationEngine,
    _decode_client_auth_session_value,
)


class _Response:
    def __init__(self, *, status_code: int = 200, payload: dict | None = None, text: str = ""):
        self.status_code = status_code
        self._payload = payload or {}
        self.text = text

    def json(self):
        return self._payload


class _FlakyNextAuthSession:
    def __init__(self, *, fail_first_base_get: bool = False, always_fail_base_get: bool = False):
        self.cookies = {}
        self.fail_first_base_get = fail_first_base_get
        self.always_fail_base_get = always_fail_base_get
        self.get_calls: list[str] = []
        self.post_calls: list[str] = []

    def get(self, url: str, timeout=None):
        self.get_calls.append(url)
        if url == f"{CHATGPT_APP}/":
            if self.always_fail_base_get or (self.fail_first_base_get and self.get_calls.count(url) == 1):
                raise RuntimeError(
                    "Failed to perform, curl: (28) Connection timed out after 15089 milliseconds"
                )
            self.cookies["oai-did"] = "did-for-test"
            return _Response()
        if url == f"{CHATGPT_APP}/api/auth/csrf":
            return _Response(payload={"csrfToken": "csrf-for-test"})
        raise AssertionError(f"unexpected GET {url}")

    def post(self, url: str, headers=None, data=None, timeout=None):
        self.post_calls.append(url)
        return _Response(payload={"url": "https://auth.openai.com/oauth/authorize?state=test"})


class _CookieJar:
    def __init__(self):
        self.values: dict[str, str] = {}
        self.set_calls: list[dict[str, str]] = []

    def set(self, name: str, value: str, domain: str = "", path: str = "/"):
        self.values[name] = value
        self.set_calls.append({"name": name, "value": value, "domain": domain, "path": path})

    def get(self, name: str, default: str = ""):
        return self.values.get(name, default)


def _bare_engine(session) -> RegistrationEngine:
    engine = object.__new__(RegistrationEngine)
    engine.session = session
    engine.logs = []
    engine.callback_logger = None
    engine.task_uuid = None
    engine.oauth_start = None
    return engine


def test_nextauth_oauth_retries_once_after_transient_curl_timeout(monkeypatch):
    monkeypatch.setattr("platforms.chatgpt.register.time.sleep", lambda _seconds: None)
    session = _FlakyNextAuthSession(fail_first_base_get=True)
    engine = _bare_engine(session)

    assert engine._start_oauth() is True

    assert session.get_calls.count(f"{CHATGPT_APP}/") == 2
    assert len(session.post_calls) == 1
    assert engine.oauth_start is not None
    assert engine.oauth_start.auth_url.startswith("https://auth.openai.com/oauth/authorize")
    assert any("第 1/2 次" in line and "重试" in line for line in engine.logs)
    assert any("重试 NextAuth OAuth（第 2/2 次）" in line for line in engine.logs)


def test_nextauth_oauth_retry_is_capped_at_one_retry(monkeypatch):
    monkeypatch.setattr("platforms.chatgpt.register.time.sleep", lambda _seconds: None)
    session = _FlakyNextAuthSession(always_fail_base_get=True)
    engine = _bare_engine(session)

    assert engine._start_oauth() is False

    assert session.get_calls.count(f"{CHATGPT_APP}/") == 2
    assert len(session.post_calls) == 0
    assert engine.oauth_start is None
    assert any("NextAuth OAuth 流程失败:" in line for line in engine.logs)


def test_protocol_email_otp_send_syncs_client_auth_session_cookie():
    cookie_jar = _CookieJar()
    session = SimpleNamespace(cookies=cookie_jar)
    engine = _bare_engine(session)
    engine._latest_client_auth_session = {}

    workspace_id = "00000000-0000-0000-0000-000000000123"
    payload = {
        OAI_CLIENT_AUTH_SESSION_COOKIE: {
            "email": "new@example.com",
            "workspaces": [{"id": workspace_id, "kind": "personal"}],
        }
    }

    decoded = engine._sync_client_auth_session_from_response(_Response(payload=payload), source="test-send")

    assert decoded["workspaces"][0]["id"] == workspace_id
    assert cookie_jar.get(OAI_CLIENT_AUTH_SESSION_COOKIE)
    assert len(cookie_jar.set_calls) == 3
    assert {call["domain"] for call in cookie_jar.set_calls} == {"auth.openai.com", ".openai.com", "openai.com"}
    assert _decode_client_auth_session_value(cookie_jar.get(OAI_CLIENT_AUTH_SESSION_COOKIE))["workspaces"][0]["id"] == workspace_id
    assert any("test-send 已同步 oai-client-auth-session" in line for line in engine.logs)


def test_browser_email_otp_send_syncs_client_auth_session_cookie():
    import platforms.chatgpt.browser_register as browser_register

    workspace_id = "00000000-0000-0000-0000-000000000456"
    payload = {
        OAI_CLIENT_AUTH_SESSION_COOKIE: {
            "email": "new@example.com",
            "workspaces": [{"id": workspace_id, "kind": "personal"}],
        }
    }
    added: list[dict] = []
    page = SimpleNamespace(context=SimpleNamespace(add_cookies=lambda cookies: added.extend(cookies)))
    logs: list[str] = []

    decoded = browser_register._sync_browser_client_auth_session_from_response(
        page,
        {"data": payload},
        logs.append,
        source="browser-test-send",
    )

    assert decoded["workspaces"][0]["id"] == workspace_id
    assert len(added) == 3
    cookie_value = added[0]["value"]
    assert added[0]["name"] == OAI_CLIENT_AUTH_SESSION_COOKIE
    assert browser_register._decode_oauth_session_cookie({OAI_CLIENT_AUTH_SESSION_COOKIE: cookie_value})["workspaces"][0]["id"] == workspace_id
    assert any("browser-test-send 已同步 oai-client-auth-session" in line for line in logs)
