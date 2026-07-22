"""ChatGPT 协议邮箱注册 worker。"""

from __future__ import annotations



import inspect
import threading
import time

from typing import Any, Callable

from core.proxy_utils import normalize_proxy_url



from platforms.chatgpt.register import RegistrationEngine, RegistrationResult





_OTP_FAILURE_MARKERS = (

    "获取验证码失败",

    "发送验证码失败",

    "验证验证码失败",

    "创建用户账户失败",

    "invalid_auth_step",

    "invalid authorization step",

    "invalid_state",

    "sign-in session is no longer valid",

    "验证码超时",

    "邮箱验证码",

    "email otp",

    "verification code",

)


_BROWSER_FALLBACK_RETRY_MARKERS = (

    "connection closed while reading from the driver",

    "browser.close",

    "browser disconnected",

    "target page, context or browser has been closed",

    "page.goto",

    "访问 authorize url 失败",

)





def _run_browser_register_isolated(
    browser_register_cls: Any,
    worker_kwargs: dict[str, Any],
    *,
    email: str,
    password: str,
    log_fn: Callable[[str], None],
) -> Any:
    """在干净同步线程中运行 Playwright/Camoufox 浏览器 fallback。

    ChatGPTBrowserRegister 内部使用 Playwright sync API。若协议注册调用栈
    来自 FastAPI/asyncio，直接启动浏览器会报：
    ``It looks like you are using Playwright Sync API inside the asyncio loop.``。
    这里保持外层同步接口不变，只把浏览器部分放进短生命周期线程。
    """

    result_box: dict[str, Any] = {}
    error_box: dict[str, BaseException] = {}

    parent_logger = getattr(log_fn, "__self__", None)
    parent_subtask: tuple[str, str] | None = None
    if parent_logger is not None and hasattr(parent_logger, "_current_subtask"):
        try:
            parent_subtask = parent_logger._current_subtask()
        except Exception:
            parent_subtask = None

    def _target() -> None:
        if parent_logger is not None and parent_subtask and parent_subtask[0]:
            try:
                parent_logger.set_subtask(parent_subtask[0], parent_subtask[1])
            except Exception:
                pass
        try:
            worker = browser_register_cls(**worker_kwargs)
            result_box["result"] = worker.run(email=email, password=password)
        except BaseException as exc:
            error_box["error"] = exc
        finally:
            if parent_logger is not None and parent_subtask and parent_subtask[0]:
                try:
                    parent_logger.clear_subtask()
                except Exception:
                    pass

    thread = threading.Thread(target=_target, name="chatgpt-browser-fallback")
    thread.start()
    thread.join()
    if error_box:
        raise error_box["error"]
    return result_box.get("result")


def _result_text(result: Any, key: str) -> str:

    if isinstance(result, dict):

        return str(result.get(key, "") or "")

    return str(getattr(result, key, "") or "")





def _result_dict(result: Any) -> dict:

    return result if isinstance(result, dict) else {}





class _MailboxEmailService:

    def __init__(self, *, mailbox, mailbox_account, provider: str):

        self.service_type = type("ST", (), {"value": provider})()

        self._mailbox = mailbox

        self._mailbox_account = mailbox_account

        self._acct = None

        self._before_ids = None



    def create_email(self, config=None):

        self._acct = self._mailbox_account

        try:

            self._before_ids = self._mailbox.get_current_ids(self._mailbox_account)

        except Exception:

            self._before_ids = set()

        return {

            "email": self._mailbox_account.email,

            "service_id": getattr(self._mailbox_account, "account_id", ""),

            "token": getattr(self._mailbox_account, "account_id", ""),

        }



    def get_verification_code(self, email=None, email_id=None, timeout=120, pattern=None, otp_sent_at=None):

        import time as _time

        acct = self._acct or self._mailbox_account

        mailbox_type = type(self._mailbox).__name__



        # 如果知道 OTP 发送时间，先等邮件投递完成再开始轮询

        effective_timeout = timeout

        realtime_wait = bool(getattr(self._mailbox, "supports_realtime_verification", False))

        if otp_sent_at is not None and not realtime_wait:

            elapsed = _time.time() - otp_sent_at

            delivery_delay = 8

            if elapsed < delivery_delay:

                wait_remaining = delivery_delay - elapsed

                print(f"[Mailbox:{mailbox_type}] OTP 发送 {elapsed:.0f}s 前，等待 {wait_remaining:.0f}s 后开始轮询（让邮件到达）")

                _time.sleep(wait_remaining)

                effective_timeout = max(30, timeout - int(wait_remaining))

        elif otp_sent_at is not None and realtime_wait:

            print(f"[Mailbox:{mailbox_type}] 启用实时收件模式，跳过固定投递等待")



        before_count = len(self._before_ids) if self._before_ids else 0

        print(f"[Mailbox:{mailbox_type}] 开始等待验证码 email={acct.email} timeout={effective_timeout}s before_ids={before_count}")



        try:

            wait_kwargs = {
                "keyword": "",
                "timeout": effective_timeout,
                "code_pattern": pattern,
                "before_ids": self._before_ids or None,
            }
            if otp_sent_at is not None:
                try:
                    signature = inspect.signature(self._mailbox.wait_for_code)
                    supports_otp_sent_at = (
                        "otp_sent_at" in signature.parameters
                        or any(
                            param.kind == inspect.Parameter.VAR_KEYWORD
                            for param in signature.parameters.values()
                        )
                    )
                except Exception:
                    supports_otp_sent_at = False
                if supports_otp_sent_at:
                    wait_kwargs["otp_sent_at"] = otp_sent_at

            code = self._mailbox.wait_for_code(

                acct, **wait_kwargs,

            )

            print(f"[Mailbox:{mailbox_type}] 轮询成功，获取到验证码: {code}")

            return code

        except TimeoutError:

            print(f"[Mailbox:{mailbox_type}] 轮询超时 ({effective_timeout}s)，未收到验证码")

            raise


    def mark_code_attempted(self, code: str = "") -> None:

        """Advance the mailbox baseline after a submitted OTP is rejected.

        When OpenAI returns ``wrong_email_otp_code`` the current mailbox state
        contains at least the stale email that produced that code.  Reusing the
        original ``before_ids`` would read the same code again in the protocol
        retry or browser fallback.  Snapshot current IDs so the next wait only
        accepts mail that arrives after we request a fresh OTP.
        """

        try:

            current_ids = set(self._mailbox.get_current_ids(self._mailbox_account) or set())

        except Exception:

            current_ids = set()

        if current_ids:

            previous = set(self._before_ids or set())

            previous.update(current_ids)

            self._before_ids = previous



    def update_status(self, success, error=None):

        return None



    @property

    def status(self):

        return None





class ChatGPTProtocolMailboxWorker:

    def __init__(

        self,

        *,

        mailbox,

        mailbox_account,

        provider: str,

        proxy_url: str | None = None,

        log_fn: Callable[[str], None] = print,

        extra: dict | None = None,

        cancel_check: Callable[[], bool] | None = None,

    ):

        if not mailbox or not mailbox_account:

            raise ValueError("ChatGPT 注册流程依赖 mailbox provider，当前未获取到邮箱账号")

        self.mailbox = mailbox

        self.mailbox_account = mailbox_account

        self.proxy_url = normalize_proxy_url(proxy_url) or None

        self.log_fn = log_fn

        self.cancel_check = cancel_check if callable(cancel_check) else (lambda: False)

        self.extra = dict(extra or {})

        email_service = _MailboxEmailService(

            mailbox=mailbox,

            mailbox_account=mailbox_account,

            provider=provider,

        )

        self.engine = RegistrationEngine(

            email_service=email_service,

            proxy_url=self.proxy_url,

            callback_logger=log_fn,

            skip_codex_oauth=self._skip_codex_oauth(),

            cancel_check=self.cancel_check,

            extra=self.extra,

        )



    def _log(self, message: str) -> None:

        try:

            self.log_fn(message)

        except Exception:

            pass


    def _raise_if_cancelled(self) -> None:

        try:

            if self.cancel_check():

                raise RuntimeError("任务已取消")

        except RuntimeError:

            raise

        except Exception:

            return


    def _skip_codex_oauth(self) -> bool:

        value = self.extra.get("skip_codex_oauth")

        if value in (None, ""):

            # 当前自动注册的 K-12 Free 账号链路不需要先走 Codex OAuth。
            # 先保留 ChatGPT NextAuth session，加入 Workspace 后再 exchange
            # workspace token 保存到数据库/导出即可，避免 Codex 登录触发 add_phone。

            return True

        if isinstance(value, bool):

            return value

        return str(value).strip().lower() not in {"0", "false", "no", "off", "否"}


    def _apply_protocol_workspace_join(self, result: RegistrationResult) -> RegistrationResult:

        from .workspace_join import (
            run_workspace_join_protocol_flow,
            workspace_join_config,
            workspace_join_enabled,
        )

        if not workspace_join_enabled(self.extra):

            return result

        session_obj = getattr(self.engine, "session", None)

        if session_obj is None:

            raise RuntimeError("Workspace Join(protocol) 需要注册后的 ChatGPT session，但当前 session 不存在")

        cfg = workspace_join_config(self.extra)

        metadata = dict(result.metadata or {})

        session_info = dict(metadata.get("session") or {})

        session_info.setdefault("access_token", result.access_token)

        session_info.setdefault("accessToken", result.access_token)

        session_info.setdefault("session_token", result.session_token)

        session_info.setdefault("sessionToken", result.session_token)

        self._log("注册完成，开始通过协议脚本加入 Workspace 并切换 Workspace session")

        updates = run_workspace_join_protocol_flow(

            session_obj,

            session_info,

            config=cfg,

            log=self._log,

        )

        workspace_result = dict(updates.get("workspace_join") or {})

        metadata["workspace_join"] = workspace_result

        if workspace_result and not workspace_result.get("ok"):

            raise RuntimeError(f"Workspace Join 失败: {workspace_result.get('error') or 'unknown'}")

        for key in ("access_token", "refresh_token", "id_token", "session_token", "account_id", "workspace_id"):

            value = updates.get(key)

            if not value:

                continue

            if key == "access_token":

                result.access_token = str(value)

            elif key == "refresh_token":

                result.refresh_token = str(value)

            elif key == "id_token":

                result.id_token = str(value)

            elif key == "session_token":

                result.session_token = str(value)

            elif key == "account_id":

                result.account_id = str(value)

            elif key == "workspace_id":

                result.workspace_id = str(value)

        if isinstance(updates.get("session"), dict):

            metadata["session"] = dict(updates["session"])

        if workspace_result.get("cpa_export"):

            metadata["cpa_export"] = workspace_result.get("cpa_export")

        result.metadata = metadata

        return result



    def _should_fallback_to_browser(self, result) -> bool:

        message = _result_text(result, "error_message").lower()

        return any(marker.lower() in message for marker in _OTP_FAILURE_MARKERS)



    def _browser_fallback_attempts(self) -> int:

        for key in ("browser_fallback_retries", "chatgpt_browser_fallback_retries"):

            value = self.extra.get(key)

            if value in (None, ""):

                continue

            try:

                return min(max(int(value), 1), 5)

            except Exception:

                self._log(f"忽略无效浏览器 fallback 重试参数 {key}={value!r}")

                break

        return 2



    @staticmethod

    def _is_retryable_browser_fallback_error(error: Exception) -> bool:

        message = str(error or "").lower()

        return any(marker in message for marker in _BROWSER_FALLBACK_RETRY_MARKERS)



    def _build_browser_otp_callback(self):

        before_ids = set()
        try:
            timeout = int(
                self.extra.get("browser_fallback_otp_timeout")
                or self.extra.get("chatgpt_browser_fallback_otp_timeout")
                or 600
            )
        except Exception:
            timeout = 600
        timeout = max(timeout, 30)

        try:

            before_ids = set(self.mailbox.get_current_ids(self.mailbox_account) or set())

        except Exception as exc:

            self._log(f"浏览器兜底读取邮箱基线失败，将继续等待验证码: {exc}")



        def _advance_before_ids_after_attempt() -> None:

            nonlocal before_ids

            try:

                current_ids = set(self.mailbox.get_current_ids(self.mailbox_account) or set())

            except Exception as exc:

                self._log(f"浏览器兜底推进邮箱基线失败，将继续使用现有基线: {exc}")

                return

            if current_ids:

                before_ids.update(current_ids)


        def otp_callback(otp_sent_at: float | None = None):

            try:
                kwargs = {

                    "keyword": "",

                    "timeout": timeout,

                    "before_ids": before_ids or None,

                }

                if otp_sent_at is not None:

                    try:

                        signature = inspect.signature(self.mailbox.wait_for_code)

                        supports_otp_sent_at = (

                            "otp_sent_at" in signature.parameters

                            or any(

                                param.kind == inspect.Parameter.VAR_KEYWORD

                                for param in signature.parameters.values()

                            )

                        )

                    except Exception:

                        supports_otp_sent_at = False

                    if supports_otp_sent_at:

                        kwargs["otp_sent_at"] = otp_sent_at

                code = self.mailbox.wait_for_code(

                    self.mailbox_account,

                    **kwargs,

                )

                if code:

                    _advance_before_ids_after_attempt()

                return code

            except TypeError:

                code = self.mailbox.wait_for_code(

                    self.mailbox_account,

                    keyword="",

                    timeout=timeout,

                )

                if code:

                    _advance_before_ids_after_attempt()

                return code



        return otp_callback



    def _browser_result_to_protocol_result(self, raw, *, email: str, password: str) -> RegistrationResult:

        raw_dict = _result_dict(raw)

        metadata = {

            "fallback": "browser",

            "cookies": raw_dict.get("cookies", ""),

            "profile": raw_dict.get("profile", {}),

            "expires_at": raw_dict.get("expires_at", ""),

            "session": raw_dict.get("session", {}),

            "workspace_join": raw_dict.get("workspace_join", None),

            "cpa_export": raw_dict.get("cpa_export", None),

        }

        return RegistrationResult(

            success=True,

            email=_result_text(raw, "email") or email,

            password=_result_text(raw, "password") or password,

            account_id=_result_text(raw, "account_id"),

            workspace_id=_result_text(raw, "workspace_id"),

            access_token=_result_text(raw, "access_token"),

            refresh_token=_result_text(raw, "refresh_token"),

            id_token=_result_text(raw, "id_token"),

            session_token=_result_text(raw, "session_token"),

            metadata=metadata,

            source="browser_fallback",

        )



    def _run_browser_fallback(self, *, email: str, password: str) -> RegistrationResult:

        from .browser_register import ChatGPTBrowserRegister
        from .workspace_join import (
            workspace_join_config,
            workspace_join_enabled,
        )



        self._raise_if_cancelled()

        self._log("协议模式验证码未送达，切换到浏览器模式继续注册...")

        workspace_cfg = workspace_join_config(self.extra) if workspace_join_enabled(self.extra) else None

        live_workspace_join = str(
            self.extra.get("chatgpt_workspace_join_live_browser") or ""
        ).strip().lower() in {"1", "true", "yes", "on", "是"}

        attempts = self._browser_fallback_attempts()

        last_error: Exception | None = None

        for attempt in range(1, attempts + 1):

            self._raise_if_cancelled()

            if attempt > 1:

                self._log(f"重试浏览器 fallback（第 {attempt}/{attempts} 次）...")

            worker_kwargs = {

                "headless": True,

                "proxy": self.proxy_url,

                "otp_callback": self._build_browser_otp_callback(),

                "phone_callback": None,

                "log_fn": self.log_fn,

            }
            if workspace_cfg and live_workspace_join:
                worker_kwargs["post_register_in_browser"] = (
                    lambda page, session_info, cfg=workspace_cfg: self._apply_browser_workspace_join_to_live_result(
                        page,
                        session_info,
                        cfg,
                    )
                )
                worker_kwargs["post_register_error_fatal"] = True

            try:

                raw = _run_browser_register_isolated(
                    ChatGPTBrowserRegister,
                    worker_kwargs,
                    email=email,
                    password=password,
                    log_fn=self.log_fn,
                )

                if workspace_cfg and not live_workspace_join:

                    raw = self._apply_protocol_workspace_join_to_browser_result(raw, workspace_cfg)

                if workspace_cfg:
                    workspace_result = dict((raw or {}).get("workspace_join") or {})
                    if not workspace_result.get("ok"):
                        raise RuntimeError(f"Workspace Join 失败: {workspace_result.get('error') or 'unknown'}")

                return self._browser_result_to_protocol_result(raw, email=email, password=password)

            except Exception as exc:

                last_error = exc

                if attempt < attempts and self._is_retryable_browser_fallback_error(exc):

                    self._log(

                        f"浏览器 fallback 失败（第 {attempt}/{attempts} 次），2 秒后重试: {exc}"

                    )

                    time.sleep(2)

                    continue

                raise

        raise RuntimeError(str(last_error or "浏览器 fallback 失败"))


    def _apply_browser_workspace_join_to_live_result(self, page: Any, raw: Any, workspace_cfg: dict[str, Any]) -> dict[str, Any]:

        from .workspace_join import run_workspace_join_browser_protocol_flow

        raw_dict = dict(_result_dict(raw))

        self._log("浏览器 fallback 注册完成，开始在当前浏览器上下文加入 Workspace 并导出 CPA/Sub2Api")

        session_info = dict(raw_dict.get("session") or {})

        for key in ("access_token", "refresh_token", "id_token", "session_token", "account_id", "workspace_id"):

            value = raw_dict.get(key)

            if value not in (None, ""):

                session_info.setdefault(key, value)

        session_info.setdefault("accessToken", raw_dict.get("access_token") or "")

        session_info.setdefault("sessionToken", raw_dict.get("session_token") or "")

        updates = run_workspace_join_browser_protocol_flow(

            page,

            session_info,

            config=workspace_cfg,

            request_session=self._browser_cookie_session(raw_dict),

            log=self._log,

        )

        raw_dict.update({key: value for key, value in updates.items() if key != "workspace_join"})

        raw_dict["workspace_join"] = updates.get("workspace_join")

        workspace_result = dict(raw_dict.get("workspace_join") or {})

        if workspace_result and not workspace_result.get("ok"):

            raise RuntimeError(f"Workspace Join 失败: {workspace_result.get('error') or 'unknown'}")

        if workspace_result.get("cpa_export"):

            raw_dict["cpa_export"] = workspace_result.get("cpa_export")

        return raw_dict



    def _browser_cookie_session(self, raw: dict[str, Any]):

        try:
            from curl_cffi import requests as cffi_requests

            session = cffi_requests.Session(impersonate="chrome136")
        except Exception:
            import requests

            session = requests.Session()

        cookie_header = str(raw.get("cookies") or "").strip()

        chatgpt_cookie_prefixes = (
            "__Host-next-auth.csrf-token",
            "__Secure-next-auth.callback-url",
            "__Secure-next-auth.session-token",
            "oai-did",
            "_account",
            "_account_is_fedramp",
            "rg_context",
            "iss_context",
            "oaicom-stable-id",
        )
        auth_cookie_prefixes = (
            "oai-login-csrf",
            "hydra_redirect",
            "oai-client-auth-session",
            "oai-client-auth-info",
            "usc_",
            "unified_session_manifest",
            "oai-sc",
            "oai-hlib",
            "__Secure-oai-is",
            "oai-did",
            "rg_context",
            "iss_context",
            "oaicom-stable-id",
        )
        shared_cookie_names = {"cf_clearance", "__cf_bm", "_cfuvid", "__cflb", "_dd_s"}

        def _matches(name: str, prefixes: tuple[str, ...]) -> bool:
            return any(name == prefix or name.startswith(f"{prefix}.") or name.startswith(prefix) for prefix in prefixes)

        def _set_cookie(name: str, value: str, *, domain: str | None = None) -> None:
            try:
                if domain:
                    session.cookies.set(name, value, domain=domain, path="/")
                else:
                    session.cookies.set(name, value)
            except Exception:
                pass

        for part in cookie_header.split(";"):

            if "=" not in part:

                continue

            name, value = part.split("=", 1)

            name = name.strip()

            value = value.strip()

            if not name:

                continue

            assigned = False
            if _matches(name, chatgpt_cookie_prefixes) or name in shared_cookie_names:
                _set_cookie(name, value, domain="chatgpt.com")
                assigned = True
            if _matches(name, auth_cookie_prefixes) or name in shared_cookie_names:
                _set_cookie(name, value, domain="auth.openai.com")
                assigned = True
            if not assigned:
                _set_cookie(name, value)

        proxy = normalize_proxy_url(self.proxy_url)

        if proxy:

            session.proxies.update({"http": proxy, "https": proxy})

        return session



    def _apply_protocol_workspace_join_to_browser_result(self, raw: Any, workspace_cfg: dict[str, Any]) -> dict[str, Any]:

        from .workspace_join import run_workspace_join_protocol_flow

        raw_dict = dict(_result_dict(raw))

        self._log("浏览器 fallback 注册完成，开始通过协议脚本加入 Workspace 并导出 CPA/Sub2Api")

        session = self._browser_cookie_session(raw_dict)

        session_info = dict(raw_dict.get("session") or {})

        for key in ("access_token", "refresh_token", "id_token", "session_token", "account_id", "workspace_id"):

            value = raw_dict.get(key)

            if value not in (None, ""):

                session_info.setdefault(key, value)

        session_info.setdefault("accessToken", raw_dict.get("access_token") or "")

        session_info.setdefault("sessionToken", raw_dict.get("session_token") or "")

        updates = run_workspace_join_protocol_flow(

            session,

            session_info,

            config=workspace_cfg,

            log=self._log,

        )

        raw_dict.update({key: value for key, value in updates.items() if key != "workspace_join"})

        raw_dict["workspace_join"] = updates.get("workspace_join")

        workspace_result = dict(raw_dict.get("workspace_join") or {})

        if workspace_result.get("cpa_export"):

            raw_dict["cpa_export"] = workspace_result.get("cpa_export")

        return raw_dict



    def run(self, *, email: str, password: str):

        self._raise_if_cancelled()

        self.engine.email = email

        self.engine.password = password

        result = self.engine.run()

        self._raise_if_cancelled()

        if not result or not result.success:

            if result and self._should_fallback_to_browser(result):

                return self._run_browser_fallback(email=email, password=password)

            raise RuntimeError(result.error_message if result else "注册失败")

        return self._apply_protocol_workspace_join(result)
