from __future__ import annotations

from typing import Any

from core.base_sms import create_phone_callbacks

from .errors import BrowserReuseRequiredError, IdentityResolutionError, RegistrationUnsupportedError
from .models import RegistrationContext


def has_reusable_oauth_browser(identity: Any) -> bool:
    return bool((getattr(identity, "chrome_user_data_dir", "") or "").strip() or (getattr(identity, "chrome_cdp_url", "") or "").strip())


def resolve_timeout(extra: dict[str, Any], keys: tuple[str, ...], default: int) -> int:
    for key in keys:
        value = extra.get(key)
        if value not in (None, ""):
            return int(value)
    return int(default)


def ensure_identity_email(ctx: RegistrationContext, message: str) -> None:
    if not getattr(ctx.identity, "email", ""):
        raise IdentityResolutionError(message)


def ensure_mailbox_identity(ctx: RegistrationContext, message: str) -> None:
    if not getattr(ctx.identity, "has_mailbox", False):
        raise IdentityResolutionError(message)


def ensure_oauth_executor_allowed(ctx: RegistrationContext, allowed_executor_types: tuple[str, ...] | None, message: str | None = None) -> None:
    if not allowed_executor_types:
        return
    if ctx.executor_type not in allowed_executor_types:
        expected = ", ".join(allowed_executor_types)
        raise RegistrationUnsupportedError(message or f"{ctx.platform_display_name} 当前 OAuth 仅支持 executor_type={expected}")


def ensure_oauth_browser_reuse(ctx: RegistrationContext, message: str) -> None:
    if not has_reusable_oauth_browser(ctx.identity):
        raise BrowserReuseRequiredError(message)


def build_otp_callback(
    ctx: RegistrationContext,
    *,
    keyword: str = "",
    timeout: int | None = None,
    code_pattern: str | None = None,
    wait_message: str = "等待验证码...",
    success_label: str = "验证码",
):
    mailbox = getattr(ctx.platform, "mailbox", None)
    mail_acct = getattr(ctx.identity, "mailbox_account", None)
    if not mailbox or not mail_acct:
        return None

    def otp_cb():
        ctx.log(wait_message)
        kwargs = {"keyword": keyword, "before_ids": getattr(ctx.identity, "before_ids", set())}
        if timeout is not None:
            kwargs["timeout"] = timeout
        if code_pattern:
            kwargs["code_pattern"] = code_pattern
        code = mailbox.wait_for_code(mail_acct, **kwargs)
        if code:
            ctx.log(f"{success_label}: {code}")
        return code

    return otp_cb


def _boolish(value: Any, default: bool = False) -> bool:
    if value in (None, ""):
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() not in {"0", "false", "no", "off", "否"}


def _normalize_provider_key_list(value: Any) -> list[str]:
    if value in (None, ""):
        return []
    if isinstance(value, (list, tuple, set)):
        raw_items = value
    else:
        raw_items = str(value).replace("\n", ",").replace(";", ",").split(",")
    keys: list[str] = []
    seen: set[str] = set()
    for item in raw_items:
        key = str(item or "").strip()
        if not key or key in seen:
            continue
        seen.add(key)
        keys.append(key)
    return keys


def _sms_country_from_settings(merged: dict[str, Any]) -> str:
    return str(
        merged.get("sms_country")
        or merged.get("phone_country")
        or merged.get("sms_activate_country")
        or merged.get("sms_activate_default_country")
        or merged.get("herosms_country")
        or merged.get("herosms_default_country")
        or merged.get("smsbower_country")
        or merged.get("smsbower_default_country")
        or ""
    ).strip()


def _sms_service_from_settings(merged: dict[str, Any], *, service: str | None, platform_name: str) -> str:
    return str(
        merged.get("sms_service")
        or merged.get("herosms_service")
        or merged.get("herosms_default_service")
        or merged.get("smsbower_service")
        or merged.get("smsbower_default_service")
        or merged.get("sms_activate_service")
        or merged.get("sms_activate_default_service")
        or service
        or platform_name
    ).strip() or platform_name


class _FailoverPhoneCallback:
    """按 provider 顺序租号/取码，当前 provider 失败后切换到下一个。"""

    def __init__(self, specs: list[dict[str, Any]], log_fn):
        self.specs = specs
        self.log = log_fn
        self.index = 0
        self.current = None
        self.current_cleanup = None
        self.completed = False
        self._resend_callback = None
        self.provider_count = len(specs)

    def _label(self, index: int | None = None) -> str:
        idx = self.index if index is None else index
        if idx < 0 or idx >= len(self.specs):
            return "-"
        return str(self.specs[idx].get("provider_key") or "-")

    def _make_current(self):
        spec = self.specs[self.index]
        callback, cleanup = create_phone_callbacks(
            str(spec["provider_key"]),
            dict(spec["config"]),
            service=str(spec["service"]),
            country=str(spec.get("country") or ""),
            log_fn=self.log,
        )
        if self._resend_callback and hasattr(callback, "set_resend_callback"):
            callback.set_resend_callback(self._resend_callback)
        self.current = callback
        self.current_cleanup = cleanup
        self.log(
            f"[SMS] failover 激活 provider {self.index + 1}/{len(self.specs)}: "
            f"{self._label()} service={spec['service']} country={spec.get('country') or 'default'}"
        )

    def _cleanup_current(self):
        cleanup = self.current_cleanup
        self.current = None
        self.current_cleanup = None
        if callable(cleanup):
            try:
                cleanup()
            except Exception as exc:
                self.log(f"[SMS] provider={self._label()} cleanup 忽略异常: {exc}")

    def _advance_after_failure(self, reason: str = "") -> bool:
        old_label = self._label()
        self._cleanup_current()
        if self.index >= len(self.specs) - 1:
            return False
        self.index += 1
        next_label = self._label()
        suffix = f"原因: {reason}" if reason else "当前服务失败"
        self.log(f"[SMS] {old_label} {suffix}，切换到下一个接码服务: {next_label}")
        return True

    def __call__(self) -> str:
        if self.completed:
            return ""
        if self.current is not None:
            return self.current()

        last_error: Exception | None = None
        while self.index < len(self.specs):
            if self.current is None:
                self._make_current()
            try:
                value = str(self.current() or "").strip()
                if value:
                    return value
                last_error = RuntimeError("未返回手机号")
                if not self._advance_after_failure("未返回手机号"):
                    break
            except Exception as exc:
                last_error = exc
                self.log(f"[SMS] provider={self._label()} 租号失败: {exc}")
                if not self._advance_after_failure(str(exc)):
                    break
        if last_error:
            raise RuntimeError(f"所有手机号接码服务均失败，最后错误: {last_error}") from last_error
        return ""

    def set_resend_callback(self, callback) -> None:
        self._resend_callback = callback
        if self.current is not None and hasattr(self.current, "set_resend_callback"):
            self.current.set_resend_callback(callback)

    def mark_code_failed(self, reason: str = "") -> None:
        if self.current is not None and hasattr(self.current, "mark_code_failed"):
            self.current.mark_code_failed(reason)

    def mark_send_failed(self, reason: str = "") -> None:
        if self.current is not None and hasattr(self.current, "mark_send_failed"):
            self.current.mark_send_failed(reason)

    def mark_send_succeeded(self) -> None:
        if self.current is not None and hasattr(self.current, "mark_send_succeeded"):
            self.current.mark_send_succeeded()

    def report_success(self) -> None:
        if self.current is not None and hasattr(self.current, "report_success"):
            self.current.report_success()
        self.completed = True

    def cleanup(self) -> None:
        was_completed = self.completed or bool(getattr(self.current, "completed", False))
        self._cleanup_current()
        if not was_completed and not self.completed and self.index < len(self.specs) - 1:
            old_label = self._label()
            self.index += 1
            self.log(f"[SMS] {old_label} 未完成，下一次重试将使用: {self._label()}")


def build_phone_callbacks(ctx: RegistrationContext, *, service: str | None = None):
    from infrastructure.provider_definitions_repository import ProviderDefinitionsRepository
    from infrastructure.provider_settings_repository import ProviderSettingsRepository

    extra = ctx.extra
    requested_provider_keys = (
        _normalize_provider_key_list(extra.get("sms_provider"))
        + _normalize_provider_key_list(extra.get("phone_provider"))
        + _normalize_provider_key_list(extra.get("sms_providers"))
        + _normalize_provider_key_list(extra.get("sms_provider_fallbacks"))
        + _normalize_provider_key_list(extra.get("phone_provider_fallbacks"))
    )
    seen_provider_keys: set[str] = set()
    requested_provider_keys = [
        key for key in requested_provider_keys
        if not (key in seen_provider_keys or seen_provider_keys.add(key))
    ]
    only_selected = _boolish(extra.get("sms_provider_only_selected"), False)
    settings_repo = ProviderSettingsRepository()
    definitions_repo = ProviderDefinitionsRepository()

    source = "task params"
    if not requested_provider_keys and not only_selected:
        default_provider_key = str(settings_repo.get_default_provider_key("sms") or "").strip()
        if default_provider_key:
            requested_provider_keys = [default_provider_key]
            source = "global default"
    if not requested_provider_keys and not only_selected:
        if extra.get("sms_activate_api_key"):
            requested_provider_keys = ["sms_activate"]
            source = "legacy sms_activate_api_key"
    if not requested_provider_keys:
        ctx.log("[SMS] 未配置手机号接码服务，phone_callback=None；邮箱注册 Free 账号通常可继续，只有遇到 add_phone 手机号验证时才需要配置 SMS provider")
        return None, None

    specs: list[dict[str, Any]] = []
    for index, provider_key in enumerate(requested_provider_keys):
        item_source = source if index == 0 else "task fallback"
        definition = definitions_repo.get_by_key("sms", provider_key)
        merged = settings_repo.resolve_runtime_settings("sms", provider_key, extra) if definition else dict(extra)

        auth_fields = []
        if definition:
            auth_fields = [
                str(field.get("key") or "").strip()
                for field in definition.get_fields()
                if str(field.get("category") or "").strip() == "auth"
            ]
        if auth_fields and not any(str(merged.get(field_key, "")).strip() for field_key in auth_fields):
            ctx.log(f"[SMS] provider={provider_key} (来源={item_source}) 认证字段 {auth_fields} 全部为空，已跳过")
            continue

        if ctx.proxy and not str(merged.get("sms_proxy") or merged.get("proxy") or "").strip():
            merged["sms_proxy"] = ctx.proxy

        country = _sms_country_from_settings(merged)
        sms_service = _sms_service_from_settings(merged, service=service, platform_name=ctx.platform_name)
        specs.append({
            "provider_key": provider_key,
            "config": merged,
            "service": sms_service,
            "country": country,
            "source": item_source,
        })

    if not specs:
        ctx.log("[SMS] 已选择的手机号接码服务均缺少认证配置，phone_callback=None")
        return None, None

    chain_label = " → ".join(str(spec["provider_key"]) for spec in specs)
    ctx.log(f"[SMS] phone_callback 已就绪: {chain_label} 来源={source}")
    if len(specs) == 1:
        spec = specs[0]
        return create_phone_callbacks(
            str(spec["provider_key"]),
            dict(spec["config"]),
            service=str(spec["service"]),
            country=str(spec.get("country") or ""),
            log_fn=ctx.log,
        )

    callback = _FailoverPhoneCallback(specs, ctx.log)
    return callback, callback.cleanup


def build_link_callback(
    ctx: RegistrationContext,
    *,
    keyword: str = "",
    timeout: int | None = None,
    wait_message: str = "等待验证链接邮件...",
    success_label: str = "验证链接",
    preview_chars: int = 80,
):
    mailbox = getattr(ctx.platform, "mailbox", None)
    mail_acct = getattr(ctx.identity, "mailbox_account", None)
    if not mailbox or not mail_acct:
        return None

    def link_cb():
        ctx.log(wait_message)
        before_ids = mailbox.get_current_ids(mail_acct)
        kwargs = {"keyword": keyword, "before_ids": before_ids}
        if timeout is not None:
            kwargs["timeout"] = timeout
        link = mailbox.wait_for_link(mail_acct, **kwargs)
        if link:
            preview = link if len(link) <= preview_chars else f"{link[:preview_chars]}..."
            ctx.log(f"{success_label}: {preview}")
        return link

    return link_cb
