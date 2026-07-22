from __future__ import annotations



import pytest



from platforms.chatgpt.register import RegistrationResult as ProtocolRegistrationResult





class _MailboxAccount:

    email = "new@example.com"

    account_id = "mailbox-1"





class _Mailbox:

    def __init__(self):

        self.before_ids_seen = None



    def get_current_ids(self, account):

        assert account is not None

        return {"old-message"}



    def wait_for_code(self, account, keyword="", timeout=600, code_pattern=None, before_ids=None):

        assert account is not None

        self.before_ids_seen = before_ids

        return "123456"





def test_protocol_mailbox_falls_back_to_browser_on_otp_timeout(monkeypatch):

    import platforms.chatgpt.browser_register as browser_register

    import platforms.chatgpt.protocol_mailbox as protocol_mailbox



    logs = []

    mailbox = _Mailbox()



    class FakeEngine:

        def __init__(self, **kwargs):

            self.email = ""

            self.password = ""



        def run(self):

            return ProtocolRegistrationResult(

                success=False,

                email=self.email,

                password=self.password,

                error_message="获取验证码失败",

            )



    class FakeBrowserRegister:

        def __init__(self, *, headless, proxy, otp_callback, phone_callback, log_fn):

            assert headless is True

            assert proxy == "http://proxy.local"

            assert phone_callback is None

            self.otp_callback = otp_callback



        def run(self, *, email, password):

            assert self.otp_callback() == "123456"

            return {

                "email": email,

                "password": password,

                "account_id": "acct_123",

                "workspace_id": "ws_123",

                "access_token": "access-token",

                "refresh_token": "refresh-token",

                "id_token": "id-token",

                "session_token": "session-token",

                "cookies": "session=abc",

                "profile": {"email": email},

                "expires_at": "2026-05-20T00:00:00Z",

            }



    monkeypatch.setattr(protocol_mailbox, "RegistrationEngine", FakeEngine)

    monkeypatch.setattr(browser_register, "ChatGPTBrowserRegister", FakeBrowserRegister)



    worker = protocol_mailbox.ChatGPTProtocolMailboxWorker(

        mailbox=mailbox,

        mailbox_account=_MailboxAccount(),

        provider="cfworker_admin_api",

        proxy_url="http://proxy.local",

        log_fn=logs.append,

    )



    result = worker.run(email="new@example.com", password="Secret123!")



    assert result.success is True

    assert result.account_id == "acct_123"

    assert result.access_token == "access-token"

    assert result.metadata["fallback"] == "browser"

    assert result.metadata["cookies"] == "session=abc"

    assert mailbox.before_ids_seen == {"old-message"}

    assert any("浏览器模式" in line for line in logs)




def test_protocol_mailbox_falls_back_to_browser_on_otp_validate_failure(monkeypatch):

    import platforms.chatgpt.browser_register as browser_register

    import platforms.chatgpt.protocol_mailbox as protocol_mailbox



    logs = []

    mailbox = _Mailbox()



    class FakeEngine:

        def __init__(self, **kwargs):

            self.email = ""

            self.password = ""



        def run(self):

            return ProtocolRegistrationResult(

                success=False,

                email=self.email,

                password=self.password,

                error_message="验证验证码失败",

            )



    class FakeBrowserRegister:

        def __init__(self, *, headless, proxy, otp_callback, phone_callback, log_fn):

            assert headless is True

            assert proxy == "http://proxy.local"

            assert phone_callback is None

            self.otp_callback = otp_callback



        def run(self, *, email, password):

            assert self.otp_callback() == "123456"

            return {

                "email": email,

                "password": password,

                "account_id": "acct_validate_fallback",

                "cookies": "session=validate-fallback",

            }



    monkeypatch.setattr(protocol_mailbox, "RegistrationEngine", FakeEngine)

    monkeypatch.setattr(browser_register, "ChatGPTBrowserRegister", FakeBrowserRegister)



    worker = protocol_mailbox.ChatGPTProtocolMailboxWorker(

        mailbox=mailbox,

        mailbox_account=_MailboxAccount(),

        provider="faka98_outlook",

        proxy_url="http://proxy.local",

        log_fn=logs.append,

    )



    result = worker.run(email="new@example.com", password="Secret123!")



    assert result.success is True

    assert result.account_id == "acct_validate_fallback"

    assert result.metadata["fallback"] == "browser"

    assert mailbox.before_ids_seen == {"old-message"}

    assert any("浏览器模式" in line for line in logs)



def test_protocol_mailbox_retries_transient_browser_driver_disconnect(monkeypatch):

    import platforms.chatgpt.browser_register as browser_register

    import platforms.chatgpt.protocol_mailbox as protocol_mailbox



    logs = []

    mailbox = _Mailbox()

    attempts = {"count": 0}



    class FakeEngine:

        def __init__(self, **kwargs):

            self.email = ""

            self.password = ""



        def run(self):

            return ProtocolRegistrationResult(

                success=False,

                email=self.email,

                password=self.password,

                error_message="验证验证码失败",

            )



    class FakeBrowserRegister:

        def __init__(self, *, headless, proxy, otp_callback, phone_callback, log_fn):

            self.otp_callback = otp_callback



        def run(self, *, email, password):

            attempts["count"] += 1

            if attempts["count"] == 1:

                raise RuntimeError("Page.goto: Connection closed while reading from the driver")

            assert self.otp_callback() == "123456"

            return {

                "email": email,

                "password": password,

                "account_id": "acct_retry_ok",

            }



    monkeypatch.setattr(protocol_mailbox, "RegistrationEngine", FakeEngine)

    monkeypatch.setattr(browser_register, "ChatGPTBrowserRegister", FakeBrowserRegister)



    worker = protocol_mailbox.ChatGPTProtocolMailboxWorker(

        mailbox=mailbox,

        mailbox_account=_MailboxAccount(),

        provider="faka98_outlook",

        proxy_url="http://proxy.local",

        log_fn=logs.append,

        extra={"browser_fallback_retries": 2},

    )



    result = worker.run(email="new@example.com", password="Secret123!")



    assert attempts["count"] == 2

    assert result.success is True

    assert result.account_id == "acct_retry_ok"

    assert any("重试浏览器 fallback" in line for line in logs)

    assert mailbox.before_ids_seen == {"old-message"}


def test_browser_fallback_runs_workspace_join_inside_live_browser(monkeypatch):
    import platforms.chatgpt.browser_register as browser_register
    import platforms.chatgpt.protocol_mailbox as protocol_mailbox
    import platforms.chatgpt.workspace_join as workspace_join

    logs = []
    mailbox = _Mailbox()
    captured = {}

    class FakeEngine:
        def __init__(self, **kwargs):
            self.email = ""
            self.password = ""

        def run(self):
            return ProtocolRegistrationResult(
                success=False,
                email=self.email,
                password=self.password,
                error_message="验证验证码失败",
            )

    class FakeBrowserRegister:
        def __init__(self, **kwargs):
            captured["kwargs"] = kwargs
            self.otp_callback = kwargs["otp_callback"]
            assert kwargs["post_register_error_fatal"] is True

        def run(self, *, email, password):
            assert self.otp_callback() == "123456"
            raw = {
                "email": email,
                "password": password,
                "account_id": "member-account",
                "access_token": "member-token",
                "session": {"accessToken": "member-token"},
            }
            extra = captured["kwargs"]["post_register_in_browser"]("live-page", raw)
            raw.update(extra)
            return raw

    def fake_browser_join(page, session_info, *, config, request_session=None, log):
        captured["join"] = {
            "page": page,
            "session_info": session_info,
            "config": config,
            "request_session": request_session,
        }
        return {
            "workspace_join": {"ok": True, "mode": "browser_protocol", "workspace_id": "workspace-1"},
            "access_token": "workspace-token",
            "account_id": "workspace-1",
            "workspace_id": "workspace-1",
            "session": {"accessToken": "workspace-token"},
        }

    monkeypatch.setattr(protocol_mailbox, "RegistrationEngine", FakeEngine)
    monkeypatch.setattr(browser_register, "ChatGPTBrowserRegister", FakeBrowserRegister)
    monkeypatch.setattr(workspace_join, "run_workspace_join_browser_protocol_flow", fake_browser_join)

    worker = protocol_mailbox.ChatGPTProtocolMailboxWorker(
        mailbox=mailbox,
        mailbox_account=_MailboxAccount(),
        provider="nloop_mailbox",
        log_fn=logs.append,
        extra={
            "chatgpt_workspace_join_live_browser": True,
            "auto_chatgpt_workspace_join": True,
            "chatgpt_workspace_join": {
                "enabled": True,
                "workspace_ids": "workspace-1",
                "export_cpa_json": False,
                "export_sub2api_json": False,
            },
        },
    )

    result = worker.run(email="new@example.com", password="Secret123!")

    assert result.success is True
    assert result.access_token == "workspace-token"
    assert result.account_id == "workspace-1"
    assert result.workspace_id == "workspace-1"
    assert result.metadata["workspace_join"]["mode"] == "browser_protocol"
    assert captured["join"]["page"] == "live-page"
    assert captured["join"]["session_info"]["access_token"] == "member-token"
    assert captured["join"]["request_session"] is not None
    assert any("当前浏览器上下文加入 Workspace" in line for line in logs)


def test_browser_fallback_otp_callback_advances_mailbox_baseline_between_attempts(monkeypatch):
    import platforms.chatgpt.browser_register as browser_register
    import platforms.chatgpt.protocol_mailbox as protocol_mailbox

    logs = []

    class ChangingMailbox:
        def __init__(self):
            self.current_ids_calls = 0
            self.before_ids_seen = []

        def get_current_ids(self, account):
            self.current_ids_calls += 1
            if self.current_ids_calls == 1:
                return {"old-message"}
            return {"old-message", "stale-otp"}

        def wait_for_code(self, account, keyword="", timeout=600, code_pattern=None, before_ids=None):
            self.before_ids_seen.append(set(before_ids or []))
            if before_ids == {"old-message"}:
                return "111111"
            if before_ids == {"old-message", "stale-otp"}:
                return "222222"
            raise AssertionError(f"unexpected before_ids={before_ids!r}")

    mailbox = ChangingMailbox()

    class FakeEngine:
        def __init__(self, **kwargs):
            self.email = ""
            self.password = ""

        def run(self):
            return ProtocolRegistrationResult(
                success=False,
                email=self.email,
                password=self.password,
                error_message="验证验证码失败",
            )

    class FakeBrowserRegister:
        def __init__(self, *, headless, proxy, otp_callback, phone_callback, log_fn):
            self.otp_callback = otp_callback

        def run(self, *, email, password):
            assert self.otp_callback() == "111111"
            assert self.otp_callback() == "222222"
            return {
                "email": email,
                "password": password,
                "account_id": "acct_baseline_ok",
            }

    monkeypatch.setattr(protocol_mailbox, "RegistrationEngine", FakeEngine)
    monkeypatch.setattr(browser_register, "ChatGPTBrowserRegister", FakeBrowserRegister)

    worker = protocol_mailbox.ChatGPTProtocolMailboxWorker(
        mailbox=mailbox,
        mailbox_account=_MailboxAccount(),
        provider="nloop_mailbox",
        log_fn=logs.append,
    )

    result = worker.run(email="new@example.com", password="Secret123!")

    assert result.success is True
    assert result.account_id == "acct_baseline_ok"
    assert mailbox.before_ids_seen == [
        {"old-message"},
        {"old-message", "stale-otp"},
    ]


def test_protocol_mailbox_falls_back_to_browser_on_create_account_step_mismatch(monkeypatch):
    import platforms.chatgpt.browser_register as browser_register
    import platforms.chatgpt.protocol_mailbox as protocol_mailbox

    logs = []
    mailbox = _Mailbox()

    class FakeEngine:
        def __init__(self, **kwargs):
            self.email = ""
            self.password = ""

        def run(self):
            return ProtocolRegistrationResult(
                success=False,
                email=self.email,
                password=self.password,
                error_message="创建用户账户失败",
            )

    class FakeBrowserRegister:
        def __init__(self, *, headless, proxy, otp_callback, phone_callback, log_fn):
            self.otp_callback = otp_callback

        def run(self, *, email, password):
            assert self.otp_callback() == "123456"
            return {
                "email": email,
                "password": password,
                "account_id": "acct_create_account_fallback",
                "cookies": "session=create-account-fallback",
            }

    monkeypatch.setattr(protocol_mailbox, "RegistrationEngine", FakeEngine)
    monkeypatch.setattr(browser_register, "ChatGPTBrowserRegister", FakeBrowserRegister)

    worker = protocol_mailbox.ChatGPTProtocolMailboxWorker(
        mailbox=mailbox,
        mailbox_account=_MailboxAccount(),
        provider="nloop_mailbox",
        log_fn=logs.append,
    )

    result = worker.run(email="new@example.com", password="Secret123!")

    assert result.success is True
    assert result.account_id == "acct_create_account_fallback"
    assert result.metadata["fallback"] == "browser"
    assert mailbox.before_ids_seen == {"old-message"}
    assert any("浏览器模式" in line for line in logs)


def test_protocol_mailbox_browser_fallback_runs_outside_running_asyncio_loop(monkeypatch):
    import asyncio

    import platforms.chatgpt.browser_register as browser_register
    import platforms.chatgpt.protocol_mailbox as protocol_mailbox

    logs = []
    mailbox = _Mailbox()

    class FakeEngine:
        def __init__(self, **kwargs):
            self.email = ""
            self.password = ""

        def run(self):
            return ProtocolRegistrationResult(
                success=False,
                email=self.email,
                password=self.password,
                error_message="invalid_auth_step",
            )

    class FakeBrowserRegister:
        def __init__(self, *, headless, proxy, otp_callback, phone_callback, log_fn):
            self.otp_callback = otp_callback

        def run(self, *, email, password):
            try:
                asyncio.get_running_loop()
            except RuntimeError:
                pass
            else:
                raise RuntimeError(
                    "It looks like you are using Playwright Sync API inside the asyncio loop."
                )
            assert self.otp_callback() == "123456"
            return {
                "email": email,
                "password": password,
                "account_id": "acct_asyncio_safe_fallback",
                "cookies": "session=asyncio-safe-fallback",
            }

    monkeypatch.setattr(protocol_mailbox, "RegistrationEngine", FakeEngine)
    monkeypatch.setattr(browser_register, "ChatGPTBrowserRegister", FakeBrowserRegister)

    worker = protocol_mailbox.ChatGPTProtocolMailboxWorker(
        mailbox=mailbox,
        mailbox_account=_MailboxAccount(),
        provider="nloop_mailbox",
        log_fn=logs.append,
    )

    async def invoke_fallback():
        return worker.run(email="new@example.com", password="Secret123!")

    result = asyncio.run(invoke_fallback())

    assert result.success is True
    assert result.account_id == "acct_asyncio_safe_fallback"
    assert result.metadata["fallback"] == "browser"
    assert any("浏览器模式" in line for line in logs)


def test_protocol_mailbox_falls_back_to_browser_on_invalid_state(monkeypatch):
    import platforms.chatgpt.browser_register as browser_register
    import platforms.chatgpt.protocol_mailbox as protocol_mailbox

    logs = []
    mailbox = _Mailbox()

    class FakeEngine:
        def __init__(self, **kwargs):
            self.email = ""
            self.password = ""

        def run(self):
            return ProtocolRegistrationResult(
                success=False,
                email=self.email,
                password=self.password,
                error_message="提交注册表单失败: HTTP 409 invalid_state sign-in session is no longer valid",
            )

    class FakeBrowserRegister:
        def __init__(self, *, headless, proxy, otp_callback, phone_callback, log_fn):
            self.otp_callback = otp_callback

        def run(self, *, email, password):
            assert self.otp_callback() == "123456"
            return {
                "email": email,
                "password": password,
                "account_id": "acct_invalid_state_fallback",
            }

    monkeypatch.setattr(protocol_mailbox, "RegistrationEngine", FakeEngine)
    monkeypatch.setattr(browser_register, "ChatGPTBrowserRegister", FakeBrowserRegister)

    worker = protocol_mailbox.ChatGPTProtocolMailboxWorker(
        mailbox=mailbox,
        mailbox_account=_MailboxAccount(),
        provider="nloop_mailbox",
        log_fn=logs.append,
    )

    result = worker.run(email="new@example.com", password="Secret123!")

    assert result.success is True
    assert result.account_id == "acct_invalid_state_fallback"
    assert result.metadata["fallback"] == "browser"
    assert any("浏览器模式" in line for line in logs)




def test_protocol_mailbox_keeps_non_otp_errors(monkeypatch):

    import platforms.chatgpt.protocol_mailbox as protocol_mailbox



    class FakeEngine:

        def __init__(self, **kwargs):

            self.email = ""

            self.password = ""



        def run(self):

            return ProtocolRegistrationResult(

                success=False,

                email=self.email,

                password=self.password,

                error_message="IP 位置不支持",

            )



    monkeypatch.setattr(protocol_mailbox, "RegistrationEngine", FakeEngine)



    worker = protocol_mailbox.ChatGPTProtocolMailboxWorker(

        mailbox=_Mailbox(),

        mailbox_account=_MailboxAccount(),

        provider="cfworker_admin_api",

        log_fn=lambda message: None,

    )



    with pytest.raises(RuntimeError, match="IP 位置不支持"):

        worker.run(email="new@example.com", password="Secret123!")





def test_protocol_mailbox_mapper_preserves_browser_fallback_metadata():

    from platforms.chatgpt.plugin import ChatGPTPlatform



    class Ctx:

        password = "Secret123!"



    result = ProtocolRegistrationResult(

        success=True,

        email="new@example.com",

        password="Secret123!",

        account_id="acct_123",

        workspace_id="ws_123",

        access_token="access-token",

        refresh_token="refresh-token",

        id_token="id-token",

        session_token="session-token",

        metadata={

            "cookies": "session=abc",

            "profile": {"email": "new@example.com"},

            "expires_at": "2026-05-20T00:00:00Z",

        },

    )



    mapped = ChatGPTPlatform().build_protocol_mailbox_adapter().result_mapper(Ctx(), result)



    assert mapped.extra["cookies"] == "session=abc"

    assert mapped.extra["profile"] == {"email": "new@example.com"}

    assert mapped.extra["expires_at"] == "2026-05-20T00:00:00Z"
