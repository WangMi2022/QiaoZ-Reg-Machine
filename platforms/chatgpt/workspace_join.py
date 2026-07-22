from __future__ import annotations

import time
import uuid
from typing import Any, Callable
from urllib.parse import parse_qs, unquote, urlencode, urlparse

from core.base_mailbox import MailboxAccount
from .cpa_session import (
    convert_chatgpt_session_to_cpa_json,
    convert_chatgpt_session_to_sub2api_json,
    export_workspace_cpa_session_from_browser,
    parse_jwt_payload,
    save_cpa_json_locally,
    save_sub2api_json_locally,
)
from .constants import CHATGPT_APP


DEFAULT_WORKSPACE_IDS = "631e1603-06cf-4f0b-b79b-d09fbfcfe98d"
AUTH_BASE_URL = "https://auth.openai.com"
AUTH_WORKSPACE_URL = f"{AUTH_BASE_URL}/workspace"
AUTH_WORKSPACE_SELECT_URL = f"{AUTH_BASE_URL}/api/accounts/workspace/select"
OAI_CLIENT_VERSION = "prod-497f333866796e100096ad083b51ca949d22e751"
OAI_BUILD_NUMBER = "7646290"
JOIN_ROUTE = "/backend-api/accounts/{account_id}/invites/request"
ACCEPT_ROUTE = "/backend-api/accounts/{account_id}/invites/accept"
CHECK_PATH = "/backend-api/accounts/check/v4-2023-04-27"
CHECK_ROUTE = "/backend-api/accounts/check/{version}"


def parse_workspace_ids(raw: Any) -> list[str]:
    text = str(raw or "").strip() or DEFAULT_WORKSPACE_IDS
    normalized = text.replace(",", "\n")
    return [item.strip() for item in normalized.splitlines() if item.strip()]


def _bool_config(value: Any, default: bool) -> bool:
    if value in (None, ""):
        return default
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() not in {"0", "false", "no", "off", "否"}


def _int_config(value: Any, default: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def workspace_join_enabled(extra: dict[str, Any] | None) -> bool:
    cfg = dict((extra or {}).get("chatgpt_workspace_join") or {})
    return _bool_config((extra or {}).get("auto_chatgpt_workspace_join", cfg.get("enabled")), False)


def workspace_join_config(extra: dict[str, Any] | None) -> dict[str, Any]:
    source = dict((extra or {}).get("chatgpt_workspace_join") or {})
    source.setdefault("workspace_ids", (extra or {}).get("workspace_ids", DEFAULT_WORKSPACE_IDS))
    source.setdefault("enabled", workspace_join_enabled(extra))
    source.setdefault("route", "request")
    source.setdefault("accept_invite", True)
    source.setdefault("export_cpa_json", True)
    source.setdefault("export_sub2api_json", True)
    source.setdefault("cpa_output_dir", "")
    source.setdefault("sub2api_output_dir", "")
    source.setdefault("interval_ms", 1500)
    source.setdefault("max_retries", 3)
    source.setdefault("retry_backoff_ms", 5000)
    source.setdefault("invite_timeout", 240)
    return source


def _log(log: Callable[[str], None] | None, message: str) -> None:
    if callable(log):
        try:
            log(message)
        except Exception:
            pass


def _first_text(*values: Any) -> str:
    for value in values:
        text = str(value or "").strip()
        if text:
            return text
    return ""


def _openai_auth_from_token(access_token: str) -> dict[str, Any]:
    payload = parse_jwt_payload(str(access_token or ""))
    auth = payload.get("https://api.openai.com/auth")
    return auth if isinstance(auth, dict) else {}


def _account_id_from_token(access_token: str) -> str:
    auth = _openai_auth_from_token(access_token)
    return _first_text(auth.get("chatgpt_account_id"), auth.get("account_id"))


def _profile_email_from_token(access_token: str) -> str:
    payload = parse_jwt_payload(str(access_token or ""))
    profile = payload.get("https://api.openai.com/profile")
    if isinstance(profile, dict):
        return _first_text(profile.get("email"), payload.get("email"))
    return _first_text(payload.get("email"))


def _plan_type_from_token(access_token: str) -> str:
    auth = _openai_auth_from_token(access_token)
    return _first_text(auth.get("chatgpt_plan_type"), auth.get("plan_type")).lower()


def _is_workspace_access_token(access_token: str, workspace_id: str) -> bool:
    account_id = _account_id_from_token(access_token)
    plan_type = _plan_type_from_token(access_token)
    return bool(access_token and (account_id == workspace_id or plan_type == "k12"))


def _workspace_token_context(access_token: str) -> str:
    return (
        f"account={_account_id_from_token(access_token) or '-'} "
        f"plan={_plan_type_from_token(access_token) or '-'}"
    )


def _session_id_from_token(access_token: str) -> str:
    payload = parse_jwt_payload(str(access_token or ""))
    return _first_text(payload.get("session_id"), payload.get("sid"))


def _session_cookie_value(session: Any, name: str) -> str:
    try:
        return str(session.cookies.get(name) or "").strip()
    except Exception:
        return ""


def _session_cookies_to_header(session: Any) -> str:
    parts: list[str] = []
    try:
        jar = session.cookies
    except Exception:
        return ""
    try:
        for cookie in jar.jar:
            name = str(getattr(cookie, "name", "") or "").strip()
            value = str(getattr(cookie, "value", "") or "")
            if name and value:
                parts.append(f"{name}={value}")
    except Exception:
        try:
            items = jar.get_dict().items()
        except Exception:
            items = []
        for name, value in items:
            if name and value:
                parts.append(f"{name}={value}")
    return "; ".join(parts)


def _browser_headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    return {
        "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
        "user-agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/136.0.0.0 Safari/537.36"
        ),
        **(extra or {}),
    }


def _response_body(response: Any) -> Any:
    try:
        return response.json()
    except Exception:
        return str(getattr(response, "text", "") or "")[:1000]


def _body_preview(body: Any, limit: int = 300) -> str:
    try:
        import json

        if isinstance(body, (dict, list)):
            text = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
        else:
            text = str(body or "")
    except Exception:
        text = str(body or "")
    text = text.replace("\r", " ").replace("\n", " ").strip()
    return text[:limit]


def _is_invalid_auth_state_text(value: Any) -> bool:
    return any(
        marker in str(value or "").lower()
        for marker in ("invalid_state", "invalid_auth_step", "sign-in session is no longer valid")
    )


def _csrf_token_from_session(session: Any) -> str:
    cookie = _session_cookie_value(session, "__Host-next-auth.csrf-token")
    if cookie:
        decoded = unquote(cookie)
        return decoded.split("|", 1)[0].split("%7C", 1)[0].strip()
    try:
        response = session.get(
            f"{CHATGPT_APP}/api/auth/csrf",
            headers=_browser_headers({"accept": "application/json", "referer": f"{CHATGPT_APP}/"}),
            timeout=20,
        )
        data = response.json()
        token = str(data.get("csrfToken") or "").strip() if isinstance(data, dict) else ""
        if token:
            return token
    except Exception:
        pass
    cookie = _session_cookie_value(session, "__Host-next-auth.csrf-token")
    return unquote(cookie).split("|", 1)[0].split("%7C", 1)[0].strip() if cookie else ""


def _session_email(session_info: dict[str, Any], access_token: str) -> str:
    session = session_info.get("session")
    if isinstance(session, dict):
        user = session.get("user")
        if isinstance(user, dict):
            email = _first_text(user.get("email"))
            if email:
                return email
    profile = session_info.get("profile")
    if isinstance(profile, dict):
        email = _first_text(profile.get("email"))
        if email:
            return email
    return _first_text(session_info.get("email"), _profile_email_from_token(access_token))


def _fetch_chatgpt_session_protocol(session: Any, *, timeout: float, log: Callable[[str], None] | None = None) -> dict[str, Any]:
    response = session.get(
        f"{CHATGPT_APP}/api/auth/session",
        headers=_browser_headers({"accept": "application/json", "referer": f"{CHATGPT_APP}/"}),
        timeout=timeout,
    )
    status = int(getattr(response, "status_code", 0) or 0)
    text = str(getattr(response, "text", "") or "")
    if status != 200:
        raise RuntimeError(f"ChatGPT session HTTP {status}: {text[:240]}")
    data = response.json() if text else {}
    if not isinstance(data, dict):
        raise RuntimeError("ChatGPT session 未返回 JSON 对象")
    data.setdefault("sessionToken", _session_cookie_value(session, "__Secure-next-auth.session-token"))
    data.setdefault("session_token", data.get("sessionToken") or "")
    data.setdefault("cookies", _session_cookies_to_header(session))
    token = str(data.get("accessToken") or data.get("access_token") or "").strip()
    _log(
        log,
        "Workspace Join(protocol): read session "
        f"account={_account_id_from_token(token) or '-'} plan={_plan_type_from_token(token) or '-'}",
    )
    return data


def _select_auth_workspace_protocol(
    session: Any,
    *,
    workspace_id: str,
    referer: str = AUTH_WORKSPACE_URL,
    timeout: float,
    log: Callable[[str], None] | None = None,
) -> str:
    _log(log, f"Workspace Join(protocol): auth workspace/select -> {workspace_id}")
    try:
        session.get(
            AUTH_WORKSPACE_URL,
            headers=_browser_headers({
                "referer": AUTH_BASE_URL,
                "sec-fetch-dest": "document",
                "sec-fetch-mode": "navigate",
                "sec-fetch-site": "same-origin",
            }),
            timeout=timeout,
            allow_redirects=False,
        )
    except Exception:
        pass

    response = session.post(
        AUTH_WORKSPACE_SELECT_URL,
        headers=_browser_headers({
            "accept": "application/json",
            "content-type": "application/json",
            "origin": AUTH_BASE_URL,
            "referer": referer,
            "sec-fetch-dest": "empty",
            "sec-fetch-mode": "cors",
            "sec-fetch-site": "same-origin",
        }),
        data=f'{{"workspace_id":"{workspace_id}"}}',
        timeout=timeout,
    )
    body = _response_body(response)
    status = int(getattr(response, "status_code", 0) or 0)
    if not (200 <= status < 300):
        raise RuntimeError(f"auth workspace/select HTTP {status}: {_body_preview(body, 500)}")
    if not isinstance(body, dict):
        raise RuntimeError(f"auth workspace/select 非 JSON 响应: {_body_preview(body, 500)}")
    page = body.get("page") if isinstance(body.get("page"), dict) else {}
    payload = page.get("payload") if isinstance(page.get("payload"), dict) else {}
    next_url = _first_text(payload.get("url"), body.get("continue_url"))
    if not next_url:
        raise RuntimeError(f"auth workspace/select 响应缺少 continue_url: {_body_preview(body, 500)}")
    if next_url.startswith("/"):
        next_url = f"{AUTH_BASE_URL}{next_url}"
    _log(log, f"Workspace Join(protocol): auth workspace/select next={next_url.split('?', 1)[0]}")
    return next_url


def _finish_chatgpt_callback_protocol(
    session: Any,
    *,
    callback_url: str,
    referer: str,
    timeout: float,
    log: Callable[[str], None] | None = None,
) -> None:
    _log(log, "Workspace Join(protocol): finish ChatGPT callback")
    response = session.get(
        callback_url,
        headers=_browser_headers({
            "referer": referer,
            "sec-fetch-dest": "document",
            "sec-fetch-mode": "navigate",
            "sec-fetch-site": "same-site",
        }),
        timeout=timeout,
        allow_redirects=True,
    )
    status = int(getattr(response, "status_code", 0) or 0)
    if not (200 <= status < 400):
        raise RuntimeError(f"finish ChatGPT callback HTTP {status}: {str(getattr(response, 'text', '') or '')[:240]}")


def _open_chatgpt_auth_entry_for_workspace_switch_protocol(
    session: Any,
    *,
    email: str,
    timeout: float,
    log: Callable[[str], None] | None = None,
) -> str:
    _log(log, "Workspace Join(protocol): refresh ChatGPT auth entry")
    session.get(
        f"{CHATGPT_APP}/",
        headers=_browser_headers({
            "sec-fetch-dest": "document",
            "sec-fetch-mode": "navigate",
            "sec-fetch-site": "none",
        }),
        timeout=timeout,
        allow_redirects=True,
    )
    csrf_token = _csrf_token_from_session(session)
    if not csrf_token:
        raise RuntimeError("刷新 auth 入口失败：缺少 ChatGPT CSRF token")
    device_id = _session_cookie_value(session, "oai-did") or str(uuid.uuid4())
    query = {
        "prompt": "login",
        "ext-oai-did": device_id,
        "auth_session_logging_id": str(uuid.uuid4()),
        "ext-passkey-client-capabilities": "0111",
        "screen_hint": "login_or_signup",
    }
    if email:
        query["login_hint"] = email
    body = urlencode({
        "callbackUrl": f"{CHATGPT_APP}/",
        "csrfToken": csrf_token,
        "json": "true",
    })
    response = session.post(
        f"{CHATGPT_APP}/api/auth/signin/openai?{urlencode(query)}",
        headers=_browser_headers({
            "accept": "*/*",
            "content-type": "application/x-www-form-urlencoded",
            "origin": CHATGPT_APP,
            "referer": f"{CHATGPT_APP}/",
            "sec-fetch-dest": "empty",
            "sec-fetch-mode": "cors",
            "sec-fetch-site": "same-origin",
        }),
        data=body,
        timeout=timeout,
        allow_redirects=True,
    )
    status = int(getattr(response, "status_code", 0) or 0)
    if status != 200:
        raise RuntimeError(f"signin/openai HTTP {status}: {str(getattr(response, 'text', '') or '')[:240]}")
    payload = response.json()
    authorize_url = str(payload.get("url") or "").strip() if isinstance(payload, dict) else ""
    if not authorize_url:
        raise RuntimeError(f"signin/openai 响应缺少 url: {_body_preview(payload, 500)}")
    authorize_response = session.get(
        authorize_url,
        headers=_browser_headers({
            "referer": f"{CHATGPT_APP}/",
            "sec-fetch-dest": "document",
            "sec-fetch-mode": "navigate",
            "sec-fetch-site": "same-site",
        }),
        timeout=timeout,
        allow_redirects=False,
    )
    location = ""
    try:
        location = str(authorize_response.headers.get("location") or "").strip()
    except Exception:
        location = ""
    next_url = location or str(getattr(authorize_response, "url", "") or authorize_url)
    if location and location.startswith("/"):
        parsed = urlparse(authorize_url)
        next_url = f"{parsed.scheme}://{parsed.netloc}{location}"
    _log(log, f"Workspace Join(protocol): refreshed auth next={next_url.split('?', 1)[0]}")
    return next_url


def _run_workspace_switch_auth_flow_protocol(
    session: Any,
    *,
    start_url: str,
    workspace_id: str,
    timeout: float,
    log: Callable[[str], None] | None = None,
) -> None:
    current_url = str(start_url or "").strip()
    for _hop in range(12):
        if current_url.startswith(f"{CHATGPT_APP}/api/auth/callback/openai"):
            _finish_chatgpt_callback_protocol(
                session,
                callback_url=current_url,
                referer=AUTH_WORKSPACE_URL,
                timeout=timeout,
                log=log,
            )
            return
        if current_url == AUTH_WORKSPACE_URL or current_url.startswith(f"{AUTH_WORKSPACE_URL}?"):
            current_url = _select_auth_workspace_protocol(
                session,
                workspace_id=workspace_id,
                referer=current_url,
                timeout=timeout,
                log=log,
            )
            continue
        if "add-phone" in current_url:
            raise RuntimeError("切换 Workspace 时触发 add-phone")
        if current_url.startswith(AUTH_BASE_URL):
            response = session.get(
                current_url,
                headers=_browser_headers({
                    "referer": CHATGPT_APP,
                    "sec-fetch-dest": "document",
                    "sec-fetch-mode": "navigate",
                    "sec-fetch-site": "same-site",
                }),
                timeout=timeout,
                allow_redirects=False,
            )
            location = str(response.headers.get("location") or "").strip()
            if location:
                if location.startswith("/"):
                    current_url = f"{AUTH_BASE_URL}{location}"
                else:
                    current_url = location
                continue
            if str(getattr(response, "url", "") or "") != current_url:
                current_url = str(getattr(response, "url", "") or current_url)
                continue
        if current_url.startswith(CHATGPT_APP):
            response = session.get(
                current_url,
                headers=_browser_headers({
                    "referer": AUTH_BASE_URL,
                    "sec-fetch-dest": "document",
                    "sec-fetch-mode": "navigate",
                    "sec-fetch-site": "same-site",
                }),
                timeout=timeout,
                allow_redirects=True,
            )
            status = int(getattr(response, "status_code", 0) or 0)
            if not (200 <= status < 400):
                raise RuntimeError(f"切换 Workspace 跳转失败: HTTP {status}")
            return
        raise RuntimeError(f"切换 Workspace 跳转未识别: {current_url.split('?', 1)[0]}")
    raise RuntimeError(f"切换 Workspace 跳转次数过多，最后停在 {current_url.split('?', 1)[0]}")


def switch_workspace_session_protocol(
    session: Any,
    session_info: dict[str, Any],
    *,
    workspace_id: str,
    access_token: str,
    timeout: float = 20.0,
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    token = str(access_token or "").strip()
    if _is_workspace_access_token(token, workspace_id):
        current = dict(session_info or {})
        current.setdefault("accessToken", token)
        current.setdefault("access_token", token)
        current.setdefault("workspace_id", workspace_id)
        return current

    email = _session_email(session_info, token)
    try:
        next_url = _select_auth_workspace_protocol(
            session,
            workspace_id=workspace_id,
            timeout=timeout,
            log=log,
        )
        _run_workspace_switch_auth_flow_protocol(
            session,
            start_url=next_url,
            workspace_id=workspace_id,
            timeout=timeout,
            log=log,
        )
    except Exception as exc:
        if not _is_invalid_auth_state_text(exc):
            raise
        _log(log, f"Workspace Join(protocol): auth session invalid，刷新入口后重试 workspace/select: {exc}")
        refreshed_url = _open_chatgpt_auth_entry_for_workspace_switch_protocol(
            session,
            email=email,
            timeout=timeout,
            log=log,
        )
        _run_workspace_switch_auth_flow_protocol(
            session,
            start_url=refreshed_url,
            workspace_id=workspace_id,
            timeout=timeout,
            log=log,
        )

    latest: dict[str, Any] = {}
    latest_token = ""
    for attempt in range(1, 7):
        latest = _fetch_chatgpt_session_protocol(session, timeout=timeout, log=log)
        latest_token = str(latest.get("accessToken") or latest.get("access_token") or "").strip()
        if _is_workspace_access_token(latest_token, workspace_id):
            latest.setdefault("workspace_id", workspace_id)
            return latest
        if attempt < 6:
            time.sleep(1)
    raise RuntimeError(
        "workspace/select 后 session AT 仍不是 Workspace 上下文: "
        f"account={_account_id_from_token(latest_token) or '-'} plan={_plan_type_from_token(latest_token) or '-'}"
    )


def _protocol_headers(
    *,
    access_token: str,
    member_account_id: str,
    device_id: str,
    session_id: str,
    target_path: str,
    target_route: str,
) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {access_token}",
        "chatgpt-account-id": member_account_id,
        "oai-client-build-number": OAI_BUILD_NUMBER,
        "oai-client-version": OAI_CLIENT_VERSION,
        "oai-device-id": device_id,
        "oai-language": "zh-CN",
        "oai-session-id": session_id,
        "x-openai-target-path": target_path,
        "x-openai-target-route": target_route,
        "Accept": "*/*",
        "Accept-Language": "zh-CN,zh;q=0.9",
        "Origin": CHATGPT_APP,
        "Referer": f"{CHATGPT_APP}/",
        "Content-Type": "application/json",
        "sec-fetch-dest": "empty",
        "sec-fetch-mode": "cors",
        "sec-fetch-site": "same-origin",
    }


def _ensure_chatgpt_origin(page, log: Callable[[str], None] | None) -> None:
    current_url = str(getattr(page, "url", "") or "")
    if "chatgpt.com" in current_url.lower():
        return
    _log(log, "Workspace Join: 当前页不在 chatgpt.com，先打开 ChatGPT 首页")
    page.goto(f"{CHATGPT_APP}/", wait_until="domcontentloaded", timeout=30000)


def _fetch_access_token_from_page(page, log: Callable[[str], None] | None) -> str:
    _ensure_chatgpt_origin(page, log)
    data = page.evaluate(
        """
        async () => {
          const response = await fetch("/api/auth/session", {
            headers: { accept: "*/*" },
            credentials: "include",
          });
          const text = await response.text().catch(() => "");
          let json = {};
          try { json = text ? JSON.parse(text) : {}; } catch (_) {}
          return {
            ok: response.ok,
            status: response.status,
            accessToken: json.accessToken || json.access_token || "",
            text: text.slice(0, 300),
          };
        }
        """
    )
    result = dict(data or {})
    token = str(result.get("accessToken") or "").strip()
    if token:
        _log(log, "Workspace Join: got accessToken from current ChatGPT page")
        return token
    raise RuntimeError(
        f"ChatGPT session did not return accessToken: HTTP {result.get('status')} "
        f"{str(result.get('text') or '')[:160]}"
    )


def _fetch_chatgpt_session_from_page(page, log: Callable[[str], None] | None = None) -> dict[str, Any]:
    _ensure_chatgpt_origin(page, log)
    data = page.evaluate(
        """
        async () => {
          const response = await fetch("/api/auth/session", {
            headers: { accept: "application/json" },
            credentials: "include",
          });
          const text = await response.text().catch(() => "");
          let json = {};
          try { json = text ? JSON.parse(text) : {}; } catch (_) {}
          return {
            ok: response.ok,
            status: response.status,
            url: response.url,
            text: text.slice(0, 500),
            json,
          };
        }
        """
    )
    result = dict(data or {})
    status = int(result.get("status") or 0)
    if not result.get("ok"):
        raise RuntimeError(f"ChatGPT session(page) HTTP {status}: {str(result.get('text') or '')[:240]}")
    session_json = result.get("json") if isinstance(result.get("json"), dict) else {}
    if not isinstance(session_json, dict):
        raise RuntimeError("ChatGPT session(page) 未返回 JSON 对象")
    token = str(session_json.get("accessToken") or session_json.get("access_token") or "").strip()
    if not token:
        raise RuntimeError(f"ChatGPT session(page) 缺少 accessToken: {str(result.get('text') or '')[:240]}")
    session_json.setdefault("access_token", token)
    session_json.setdefault("accessToken", token)
    _log(
        log,
        "Workspace Join(browser): read session "
        f"account={_account_id_from_token(token) or '-'} plan={_plan_type_from_token(token) or '-'}",
    )
    return session_json


def request_workspace_join_actions_in_browser(
    page,
    *,
    access_token: str = "",
    workspace_ids: list[str],
    route: str = "request",
    accept_invite: bool = True,
    interval_ms: int = 1500,
    max_retries: int = 3,
    retry_backoff_ms: int = 5000,
    log: Callable[[str], None] | None = None,
) -> list[dict[str, Any]]:
    """在真实浏览器上下文里调用 Workspace request/accept。

    这个路径保留浏览器 TLS/JS/Cookie 上下文，避免关闭浏览器后用协议 session
    重新拼 cookie 导致 WAF/Cloudflare 或 431 请求头过大。
    """
    _ensure_chatgpt_origin(page, log)
    token = str(access_token or "").strip()
    if not token:
        token = _fetch_access_token_from_page(page, log)
    if not token:
        raise RuntimeError("缺少 ChatGPT access_token，无法发送 workspace join request")

    requested_route = str(route or "request").strip().lower()
    if requested_route not in {"request", "accept", "both", "none"}:
        requested_route = "request"
    if requested_route == "none":
        return []
    actions = ["request", "accept"] if requested_route == "both" else [requested_route]
    if accept_invite and requested_route == "request":
        actions.append("accept")

    results: list[dict[str, Any]] = []
    member_account_id = _account_id_from_token(token)
    session_id = _session_id_from_token(token) or str(uuid.uuid4())
    for index, ws_id in enumerate(workspace_ids):
        workspace_id = str(ws_id or "").strip()
        if not workspace_id:
            continue
        workspace_result: dict[str, Any] = {
            "workspace_id": workspace_id,
            "ok": False,
            "joined": False,
            "action_ok": False,
            "actions": [],
        }
        for action in actions:
            last_action: dict[str, Any] = {}
            for attempt in range(max(int(max_retries), 0) + 1):
                _log(
                    log,
                    f"Workspace Join(browser): {action} -> {workspace_id} "
                    f"(第 {attempt + 1} 次)",
                )
                result = page.evaluate(
                    """
                    async ({ wsId, action, token, accountId, sessionId }) => {
                      const targetPath = `/backend-api/accounts/${encodeURIComponent(wsId)}/invites/${action}`;
                      const response = await fetch(targetPath, {
                        method: "POST",
                        credentials: "include",
                        mode: "cors",
                        headers: {
                          accept: "*/*",
                          authorization: `Bearer ${token}`,
                          "chatgpt-account-id": accountId || "",
                          "content-type": "application/json",
                          "oai-device-id": (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
                          "oai-language": navigator.language || "zh-CN",
                          "oai-session-id": sessionId || "",
                          "x-openai-target-path": targetPath,
                          "x-openai-target-route": `/backend-api/accounts/{account_id}/invites/${action}`,
                        },
                        body: "",
                      });
                      const text = await response.text().catch(() => "");
                      let json = null;
                      try { json = text ? JSON.parse(text) : null; } catch (_) {}
                      return {
                        ok: response.ok,
                        status: response.status,
                        url: response.url,
                        text: text.slice(0, 500),
                        json,
                      };
                    }
                    """,
                    {
                        "wsId": workspace_id,
                        "action": action,
                        "token": token,
                        "accountId": member_account_id,
                        "sessionId": session_id,
                    },
                )
                last_action = {
                    "action": action,
                    "ok": bool((result or {}).get("ok")),
                    "status": int((result or {}).get("status") or 0),
                    "body": (result or {}).get("json") if (result or {}).get("json") is not None else str((result or {}).get("text") or ""),
                }
                _log(
                    log,
                    f"Workspace Join(browser): {action} HTTP {last_action['status']}: "
                    f"{_body_preview(last_action.get('body'))}",
                )
                if last_action["ok"]:
                    break
                if attempt < max(int(max_retries), 0):
                    time.sleep(max(int(retry_backoff_ms), 0) / 1000)
            workspace_result["actions"].append(last_action)

        try:
            check_result = page.evaluate(
                """
                async ({ token, accountId, sessionId }) => {
                  const targetPath = "/backend-api/accounts/check/v4-2023-04-27";
                  const response = await fetch(targetPath, {
                    method: "GET",
                    credentials: "include",
                    mode: "cors",
                    headers: {
                      accept: "application/json",
                      authorization: `Bearer ${token}`,
                      "chatgpt-account-id": accountId || "",
                      "oai-device-id": (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
                      "oai-language": navigator.language || "zh-CN",
                      "oai-session-id": sessionId || "",
                      "x-openai-target-path": targetPath,
                      "x-openai-target-route": "/backend-api/accounts/check/{version}",
                    },
                  });
                  const text = await response.text().catch(() => "");
                  let json = null;
                  try { json = text ? JSON.parse(text) : null; } catch (_) {}
                  return { ok: response.ok, status: response.status, text: text.slice(0, 1000), json };
                }
                """,
                {"token": token, "accountId": member_account_id, "sessionId": session_id},
            )
            check_body = (check_result or {}).get("json") if (check_result or {}).get("json") is not None else str((check_result or {}).get("text") or "")
            joined = _workspace_visible_in_check_body(check_body, workspace_id)
            workspace_result["joined"] = joined
            workspace_result["check_status"] = int((check_result or {}).get("status") or 0)
            workspace_result["check_body"] = check_body
            _log(
                log,
                f"Workspace Join(browser): check HTTP {workspace_result['check_status']}, joined={joined}: "
                f"{_body_preview(check_body)}",
            )
        except Exception as exc:
            workspace_result["error"] = f"check failed: {exc}"
            _log(log, f"Workspace Join(browser): check 异常: {exc}")

        workspace_result["action_ok"] = any(bool(item.get("ok")) for item in workspace_result.get("actions") or [])
        workspace_result["ok"] = bool(workspace_result["joined"] or workspace_result["action_ok"])
        results.append(workspace_result)
        if index < len(workspace_ids) - 1:
            time.sleep(max(int(interval_ms), 0) / 1000)
    return results


def _select_auth_workspace_in_browser(
    page,
    *,
    workspace_id: str,
    referer: str = AUTH_WORKSPACE_URL,
    timeout_ms: int = 60000,
    log: Callable[[str], None] | None = None,
) -> str:
    _log(log, f"Workspace Join(browser): auth workspace/select -> {workspace_id}")
    page.goto(AUTH_WORKSPACE_URL, wait_until="domcontentloaded", timeout=timeout_ms)
    result = page.evaluate(
        """
        async ({ endpoint, workspaceId }) => {
          const response = await fetch(endpoint, {
            method: "POST",
            credentials: "include",
            mode: "cors",
            headers: {
              accept: "application/json",
              "content-type": "application/json",
            },
            body: JSON.stringify({ workspace_id: workspaceId }),
          });
          const text = await response.text().catch(() => "");
          let json = null;
          try { json = text ? JSON.parse(text) : null; } catch (_) {}
          return {
            ok: response.ok,
            status: response.status,
            url: response.url,
            pageUrl: location.href,
            text: text.slice(0, 1000),
            json,
          };
        }
        """,
        {"endpoint": AUTH_WORKSPACE_SELECT_URL, "workspaceId": workspace_id},
    )
    body = (result or {}).get("json") if (result or {}).get("json") is not None else str((result or {}).get("text") or "")
    status = int((result or {}).get("status") or 0)
    if not (200 <= status < 300):
        raise RuntimeError(f"auth workspace/select HTTP {status}: {_body_preview(body, 500)}")
    if not isinstance(body, dict):
        raise RuntimeError(f"auth workspace/select 非 JSON 响应: {_body_preview(body, 500)}")
    page_data = body.get("page") if isinstance(body.get("page"), dict) else {}
    payload = page_data.get("payload") if isinstance(page_data.get("payload"), dict) else {}
    next_url = _first_text(payload.get("url"), body.get("continue_url"))
    if not next_url:
        raise RuntimeError(f"auth workspace/select 响应缺少 continue_url: {_body_preview(body, 500)}")
    if next_url.startswith("/"):
        next_url = f"{AUTH_BASE_URL}{next_url}"
    _log(log, f"Workspace Join(browser): auth workspace/select next={next_url.split('?', 1)[0]}")
    return next_url


def _open_chatgpt_auth_entry_for_workspace_switch_in_browser(
    page,
    *,
    email: str,
    timeout_ms: int = 60000,
    log: Callable[[str], None] | None = None,
) -> str:
    _log(log, "Workspace Join(browser): refresh ChatGPT auth entry")
    page.goto(f"{CHATGPT_APP}/", wait_until="domcontentloaded", timeout=timeout_ms)
    result = page.evaluate(
        """
        async ({ email }) => {
          const csrfResponse = await fetch("/api/auth/csrf", {
            method: "GET",
            credentials: "include",
            headers: { accept: "application/json" },
          });
          const csrfJson = await csrfResponse.json().catch(() => ({}));
          const csrfToken = String(csrfJson.csrfToken || "");
          if (!csrfToken) {
            return { ok: false, status: csrfResponse.status, text: "missing csrfToken" };
          }
          const query = new URLSearchParams({
            prompt: "login",
            "ext-oai-did": (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
            auth_session_logging_id: (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
            "ext-passkey-client-capabilities": "0111",
            screen_hint: "login_or_signup",
          });
          if (email) query.set("login_hint", email);
          const body = new URLSearchParams({
            callbackUrl: "https://chatgpt.com/",
            csrfToken,
            json: "true",
          });
          const response = await fetch(`/api/auth/signin/openai?${query.toString()}`, {
            method: "POST",
            credentials: "include",
            headers: {
              accept: "*/*",
              "content-type": "application/x-www-form-urlencoded",
            },
            body,
          });
          const text = await response.text().catch(() => "");
          let json = null;
          try { json = text ? JSON.parse(text) : null; } catch (_) {}
          return { ok: response.ok, status: response.status, text: text.slice(0, 1000), json };
        }
        """,
        {"email": email},
    )
    body = (result or {}).get("json") if (result or {}).get("json") is not None else str((result or {}).get("text") or "")
    status = int((result or {}).get("status") or 0)
    if not (200 <= status < 300):
        raise RuntimeError(f"signin/openai(page) HTTP {status}: {_body_preview(body, 500)}")
    authorize_url = str(body.get("url") or "").strip() if isinstance(body, dict) else ""
    if not authorize_url:
        raise RuntimeError(f"signin/openai(page) 响应缺少 url: {_body_preview(body, 500)}")
    page.goto(authorize_url, wait_until="domcontentloaded", timeout=timeout_ms)
    next_url = str(getattr(page, "url", "") or authorize_url)
    _log(log, f"Workspace Join(browser): refreshed auth next={next_url.split('?', 1)[0]}")
    return next_url


def _run_workspace_switch_auth_flow_in_browser(
    page,
    *,
    start_url: str,
    workspace_id: str,
    timeout_ms: int = 60000,
    log: Callable[[str], None] | None = None,
) -> None:
    current_url = str(start_url or "").strip()
    for _hop in range(12):
        if current_url == AUTH_WORKSPACE_URL or current_url.startswith(f"{AUTH_WORKSPACE_URL}?"):
            current_url = _select_auth_workspace_in_browser(
                page,
                workspace_id=workspace_id,
                referer=current_url,
                timeout_ms=timeout_ms,
                log=log,
            )
            continue
        if "add-phone" in current_url:
            raise RuntimeError("切换 Workspace 时触发 add-phone")
        if current_url.startswith(CHATGPT_APP):
            _log(log, f"Workspace Join(browser): goto ChatGPT callback {current_url.split('?', 1)[0]}")
            page.goto(current_url, wait_until="domcontentloaded", timeout=timeout_ms)
            return
        if current_url.startswith(AUTH_BASE_URL):
            _log(log, f"Workspace Join(browser): goto auth step {current_url.split('?', 1)[0]}")
            page.goto(current_url, wait_until="domcontentloaded", timeout=timeout_ms)
            next_url = str(getattr(page, "url", "") or current_url)
            if next_url != current_url:
                current_url = next_url
                continue
            if next_url.startswith(f"{AUTH_WORKSPACE_URL}"):
                current_url = next_url
                continue
            return
        raise RuntimeError(f"切换 Workspace 跳转未识别: {current_url.split('?', 1)[0]}")
    raise RuntimeError(f"切换 Workspace 跳转次数过多，最后停在 {current_url.split('?', 1)[0]}")


def switch_workspace_session_in_browser(
    page,
    session_info: dict[str, Any],
    *,
    workspace_id: str,
    access_token: str,
    timeout_ms: int = 60000,
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    token = str(access_token or "").strip()
    if _is_workspace_access_token(token, workspace_id):
        current = dict(session_info or {})
        current.setdefault("accessToken", token)
        current.setdefault("access_token", token)
        current.setdefault("workspace_id", workspace_id)
        return current

    email = _session_email(session_info, token)
    try:
        next_url = _select_auth_workspace_in_browser(
            page,
            workspace_id=workspace_id,
            timeout_ms=timeout_ms,
            log=log,
        )
        _run_workspace_switch_auth_flow_in_browser(
            page,
            start_url=next_url,
            workspace_id=workspace_id,
            timeout_ms=timeout_ms,
            log=log,
        )
    except Exception as exc:
        if not _is_invalid_auth_state_text(exc):
            raise
        _log(log, f"Workspace Join(browser): auth session invalid，刷新入口后重试 workspace/select: {exc}")
        _open_chatgpt_auth_entry_for_workspace_switch_in_browser(
            page,
            email=email,
            timeout_ms=timeout_ms,
            log=log,
        )
        next_url = _select_auth_workspace_in_browser(
            page,
            workspace_id=workspace_id,
            timeout_ms=timeout_ms,
            log=log,
        )
        _run_workspace_switch_auth_flow_in_browser(
            page,
            start_url=next_url,
            workspace_id=workspace_id,
            timeout_ms=timeout_ms,
            log=log,
        )

    latest: dict[str, Any] = {}
    latest_token = ""
    for attempt in range(1, 7):
        latest = _fetch_chatgpt_session_from_page(page, log=log)
        latest_token = str(latest.get("accessToken") or latest.get("access_token") or "").strip()
        if _is_workspace_access_token(latest_token, workspace_id):
            latest.setdefault("workspace_id", workspace_id)
            return latest
        if attempt < 6:
            time.sleep(1)
    raise RuntimeError(
        "workspace/select 后 session AT 仍不是 Workspace 上下文: "
        f"account={_account_id_from_token(latest_token) or '-'} plan={_plan_type_from_token(latest_token) or '-'}"
    )


def run_workspace_join_browser_protocol_flow(
    page,
    session_info: dict[str, Any],
    *,
    config: dict[str, Any],
    request_session: Any | None = None,
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    workspace_ids = parse_workspace_ids(config.get("workspace_ids"))
    result: dict[str, Any] = {
        "ok": False,
        "mode": "browser_protocol",
        "workspace_ids": workspace_ids,
        "request_results": [],
        "cpa_export": None,
    }
    top_level_updates: dict[str, Any] = {}
    if not workspace_ids:
        result["error"] = "no workspace ids"
        return {"workspace_join": result}

    access_token = str(
        session_info.get("access_token")
        or session_info.get("accessToken")
        or ""
    ).strip()
    if not access_token:
        access_token = _fetch_access_token_from_page(page, log)

    try:
        if request_session is not None:
            _log(log, "Workspace Join(browser): 使用协议 session 发送 request/accept，浏览器仅负责 workspace/select")
            request_results = request_workspace_join_protocol(
                request_session,
                access_token=access_token,
                workspace_ids=workspace_ids,
                route=str(config.get("route") or "request"),
                accept_invite=_bool_config(config.get("accept_invite"), True),
                timeout=float(config.get("timeout") or 20.0),
                log=log,
            )
        else:
            request_results = request_workspace_join_actions_in_browser(
                page,
                access_token=access_token,
                workspace_ids=workspace_ids,
                route=str(config.get("route") or "request"),
                accept_invite=_bool_config(config.get("accept_invite"), True),
                interval_ms=_int_config(config.get("interval_ms"), 1500),
                max_retries=_int_config(config.get("max_retries"), 3),
                retry_backoff_ms=_int_config(config.get("retry_backoff_ms"), 5000),
                log=log,
            )
        result["request_results"] = request_results
        result["request_ok"] = any(bool(item.get("ok") or item.get("joined") or item.get("action_ok")) for item in request_results)
    except Exception as exc:
        result["error"] = f"workspace request failed: {exc}"
        return {"workspace_join": result}

    if not result.get("request_ok"):
        result["error"] = "workspace request failed"
        return {"workspace_join": result}

    workspace_id = _first_text(*[
        str(item.get("workspace_id") or "")
        for item in result["request_results"]
        if bool(item.get("ok") or item.get("joined") or item.get("action_ok"))
    ]) or workspace_ids[0]

    try:
        switched_session = switch_workspace_session_in_browser(
            page,
            session_info,
            workspace_id=workspace_id,
            access_token=access_token,
            timeout_ms=int(float(config.get("timeout") or 60.0) * 1000),
            log=log,
        )
    except Exception as exc:
        result["error"] = f"exchange workspace token failed: {exc}"
        return {"workspace_join": result}

    switched_access_token = str(
        switched_session.get("accessToken")
        or switched_session.get("access_token")
        or ""
    ).strip()
    if switched_access_token:
        top_level_updates["access_token"] = switched_access_token
        top_level_updates["account_id"] = _account_id_from_token(switched_access_token)
    switched_session_token = str(
        switched_session.get("sessionToken")
        or switched_session.get("session_token")
        or ""
    ).strip()
    if switched_session_token:
        top_level_updates["session_token"] = switched_session_token
    top_level_updates["session"] = switched_session

    if (
        _bool_config(config.get("export_cpa_json"), True)
        or _bool_config(config.get("export_sub2api_json"), True)
    ):
        try:
            export_result = export_workspace_cpa_session_from_protocol(
                switched_session,
                workspace_id=workspace_id,
                output_dir=str(config.get("cpa_output_dir") or "").strip() or None,
                sub2api_output_dir=str(config.get("sub2api_output_dir") or "").strip() or None,
                export_cpa_json=_bool_config(config.get("export_cpa_json"), True),
                export_sub2api_json=_bool_config(config.get("export_sub2api_json"), True),
                log=log,
            )
            result["cpa_export"] = {
                key: value
                for key, value in export_result.items()
                if key not in {"access_token", "refresh_token", "id_token", "session_token", "session"}
            }
            for source_key, target_key in (
                ("access_token", "access_token"),
                ("refresh_token", "refresh_token"),
                ("id_token", "id_token"),
                ("session_token", "session_token"),
                ("account_id", "account_id"),
                ("expired", "expires_at"),
            ):
                value = export_result.get(source_key)
                if value not in (None, ""):
                    top_level_updates[target_key] = value
            top_level_updates["session"] = export_result.get("session") or switched_session
        except Exception as exc:
            result["error"] = f"session export failed: {exc}"
            result["cpa_export"] = {"ok": False, "error": str(exc)}
            return {"workspace_join": result}

    result["ok"] = True
    result["workspace_id"] = workspace_id
    top_level_updates["workspace_id"] = workspace_id
    return {"workspace_join": result, **top_level_updates}


def _workspace_visible_in_check_body(check_body: Any, workspace_id: str) -> bool:
    if not isinstance(check_body, dict):
        return False
    accounts = check_body.get("accounts", {})
    if isinstance(accounts, dict):
        return workspace_id in accounts
    if isinstance(accounts, list):
        for item in accounts:
            if not isinstance(item, dict):
                continue
            account = item.get("account", item)
            if not isinstance(account, dict):
                account = {}
            if (
                str(account.get("account_id") or "") == workspace_id
                or str(item.get("id") or "") == workspace_id
                or str(item.get("account_id") or "") == workspace_id
            ):
                return True
    return False


def _check_workspace_joined_protocol(
    session: Any,
    *,
    access_token: str,
    member_account_id: str,
    workspace_id: str,
    device_id: str,
    session_id: str,
    timeout: float,
) -> tuple[bool, Any, int]:
    headers = _protocol_headers(
        access_token=access_token,
        member_account_id=member_account_id,
        device_id=device_id,
        session_id=session_id,
        target_path=CHECK_PATH,
        target_route=CHECK_ROUTE,
    )
    response = session.get(
        f"{CHATGPT_APP}{CHECK_PATH}",
        headers=headers,
        timeout=timeout,
    )
    try:
        body = response.json()
    except Exception:
        body = str(getattr(response, "text", "") or "")[:500]
    return _workspace_visible_in_check_body(body, workspace_id), body, int(getattr(response, "status_code", 0) or 0)


def request_workspace_join_protocol(
    session: Any,
    *,
    access_token: str,
    workspace_ids: list[str],
    route: str = "request",
    accept_invite: bool = True,
    timeout: float = 20.0,
    log: Callable[[str], None] | None = None,
) -> list[dict[str, Any]]:
    """通过 ChatGPT 后端 API 加入 Workspace，不打开 Codex/OAuth 浏览器。

    这是桌面脚本 ``register_chatgpt_protocol.py`` 中 join_workspace + check
    逻辑的服务端版本：用注册完成后的 ChatGPT NextAuth accessToken 调
    ``/backend-api/accounts/{workspace_id}/invites/request``，必要时继续调
    ``/accept``，最后用 ``/backend-api/accounts/check`` 验证 Workspace 是否已
    出现在当前账号列表里。
    """
    token = str(access_token or "").strip()
    if not token:
        raise RuntimeError("缺少 ChatGPT access_token，无法通过协议加入 Workspace")
    member_account_id = _account_id_from_token(token)
    if not member_account_id:
        raise RuntimeError("access_token 中未找到当前账号 account_id")

    requested_route = str(route or "request").strip().lower()
    if requested_route not in {"request", "accept", "both", "none"}:
        requested_route = "request"
    if requested_route == "none":
        return []

    if requested_route == "both":
        actions = ["request", "accept"]
    else:
        actions = [requested_route]
        if accept_invite and requested_route == "request":
            actions.append("accept")

    device_id = (
        _session_cookie_value(session, "oai-did")
        or _session_cookie_value(session, "oai_device_id")
        or str(uuid.uuid4())
    )
    session_id = _session_id_from_token(token) or str(uuid.uuid4())
    results: list[dict[str, Any]] = []
    for ws_id in workspace_ids:
        workspace_id = str(ws_id or "").strip()
        if not workspace_id:
            continue
        workspace_result: dict[str, Any] = {
            "workspace_id": workspace_id,
            "ok": False,
            "joined": False,
            "action_ok": False,
            "actions": [],
        }
        for action in actions:
            route_template = ACCEPT_ROUTE if action == "accept" else JOIN_ROUTE
            target_path = route_template.format(account_id=workspace_id)
            headers = _protocol_headers(
                access_token=token,
                member_account_id=member_account_id,
                device_id=device_id,
                session_id=session_id,
                target_path=target_path,
                target_route=route_template,
            )
            _log(log, f"Workspace Join(protocol): {action} -> {workspace_id}")
            try:
                # k12-reg 的成功实现这里发送空 body，而不是 "{}"。
                # OpenAI 该端点对当前登录上下文较敏感，尽量贴近浏览器 fetch。
                response = session.post(
                    f"{CHATGPT_APP}{target_path}",
                    headers=headers,
                    data="",
                    timeout=timeout,
                )
                body = _response_body(response)
                action_result = {
                    "action": action,
                    "ok": 200 <= int(getattr(response, "status_code", 0) or 0) < 300,
                    "status": int(getattr(response, "status_code", 0) or 0),
                    "body": body,
                }
                workspace_result["actions"].append(action_result)
                _log(
                    log,
                    f"Workspace Join(protocol): {action} HTTP {action_result['status']}: "
                    f"{_body_preview(body)}",
                )
            except Exception as exc:
                workspace_result["actions"].append({
                    "action": action,
                    "ok": False,
                    "status": 0,
                    "error": str(exc),
                })
                _log(log, f"Workspace Join(protocol): {action} 异常: {exc}")

        try:
            joined, check_body, check_status = _check_workspace_joined_protocol(
                session,
                access_token=token,
                member_account_id=member_account_id,
                workspace_id=workspace_id,
                device_id=device_id,
                session_id=session_id,
                timeout=timeout,
            )
            workspace_result["joined"] = joined
            workspace_result["action_ok"] = any(bool(item.get("ok")) for item in workspace_result.get("actions") or [])
            workspace_result["ok"] = bool(joined or workspace_result["action_ok"])
            workspace_result["check_status"] = check_status
            workspace_result["check_body"] = check_body
            _log(
                log,
                f"Workspace Join(protocol): check HTTP {check_status}, joined={joined}: "
                f"{_body_preview(check_body)}",
            )
        except Exception as exc:
            workspace_result["error"] = f"check failed: {exc}"
            _log(log, f"Workspace Join(protocol): check 异常: {exc}")
        results.append(workspace_result)
    return results


def exchange_workspace_token_protocol(
    session: Any,
    *,
    workspace_id: str,
    timeout: float = 20.0,
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    workspace_id = str(workspace_id or "").strip()
    if not workspace_id:
        raise RuntimeError("缺少 workspace_id，无法切换 Workspace session")
    _log(log, f"Workspace Join(protocol): exchange_workspace_token -> {workspace_id}")
    response = session.get(
        f"{CHATGPT_APP}/api/auth/session"
        f"?exchange_workspace_token=true&workspace_id={workspace_id}&reason=setCurrentAccount",
        headers={"accept": "application/json", "referer": f"{CHATGPT_APP}/"},
        timeout=timeout,
    )
    status = int(getattr(response, "status_code", 0) or 0)
    if status != 200:
        raise RuntimeError(f"exchange_workspace_token HTTP {status}: {str(getattr(response, 'text', '') or '')[:200]}")
    data = response.json() if getattr(response, "text", "") else {}
    if not isinstance(data, dict):
        raise RuntimeError("exchange_workspace_token 未返回 JSON 对象")
    access_token = str(data.get("accessToken") or data.get("access_token") or "").strip()
    if not access_token:
        raise RuntimeError("exchange_workspace_token 未返回 access_token")
    data.setdefault("sessionToken", _session_cookie_value(session, "__Secure-next-auth.session-token"))
    data.setdefault("session_token", data.get("sessionToken") or "")
    data.setdefault("cookies", _session_cookies_to_header(session))
    data.setdefault("workspace_id", workspace_id)
    token_account_id = _account_id_from_token(access_token)
    token_plan_type = _plan_type_from_token(access_token)
    if token_account_id:
        # ChatGPT's exchange endpoint may leave ``session.account`` describing
        # the personal/free account while the returned accessToken is already
        # scoped to the K-12 workspace.  CPA/Sub2Api export reads account data
        # from the session object first, so normalise the session to the token
        # context before exporting.
        data["account_id"] = token_account_id
        account = dict(data.get("account") or {})
        account["id"] = token_account_id
        if token_plan_type:
            account["planType"] = token_plan_type
            account["plan_type"] = token_plan_type
        if token_plan_type == "k12":
            account.setdefault("structure", "workspace")
        data["account"] = account
    _log(log, f"Workspace Join(protocol): exchange token ok {_workspace_token_context(access_token)}")
    return data


def _select_workspace_id_for_token_exchange(
    request_results: list[dict[str, Any]],
    workspace_ids: list[str],
) -> str:
    """Prefer a Workspace that check already proves as joined.

    ``/invites/request`` and ``/accept`` can both return ``{"success": true}``
    even for an ID that is not visible in ``/accounts/check`` yet.  Token
    exchange only succeeds for a joined/visible account, so choosing a mere
    ``action_ok`` result first can force the flow down the slower auth
    workspace/select path and still end up with a free token.
    """

    for predicate in (
        lambda item: bool(item.get("joined")),
        lambda item: bool(item.get("ok")),
        lambda item: bool(item.get("action_ok")),
    ):
        for item in request_results:
            workspace_id = str(item.get("workspace_id") or "").strip()
            if workspace_id and predicate(item):
                return workspace_id
    return workspace_ids[0] if workspace_ids else ""


def export_workspace_cpa_session_from_protocol(
    session_json: dict[str, Any],
    *,
    workspace_id: str = "",
    output_dir: str | None = None,
    sub2api_output_dir: str | None = None,
    export_cpa_json: bool = True,
    export_sub2api_json: bool = True,
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    if not isinstance(session_json, dict):
        raise RuntimeError("session_json must be a dict")
    workspace_id = str(workspace_id or session_json.get("workspace_id") or "").strip()
    cpa_json = convert_chatgpt_session_to_cpa_json(session_json)
    sub2api_json = convert_chatgpt_session_to_sub2api_json(session_json, workspace_id=workspace_id)
    cpa_path = None
    sub2api_path = None
    if export_cpa_json:
        cpa_path = save_cpa_json_locally(
            cpa_json,
            email=str(cpa_json.get("email") or ""),
            output_dir=output_dir,
        )
    if export_sub2api_json:
        sub2api_path = save_sub2api_json_locally(
            sub2api_json,
            email=str(cpa_json.get("email") or ""),
            output_dir=sub2api_output_dir if sub2api_output_dir is not None else output_dir,
        )
    if cpa_path:
        _log(log, f"Workspace Join(protocol): CPA JSON saved to {cpa_path}")
    if sub2api_path:
        _log(log, f"Workspace Join(protocol): Sub2Api JSON saved to {sub2api_path}")
    return {
        "ok": True,
        "path": str(cpa_path or sub2api_path or ""),
        "cpa_path": str(cpa_path or ""),
        "sub2api_path": str(sub2api_path or ""),
        "workspace_id": workspace_id,
        "email": cpa_json.get("email", ""),
        "account_id": cpa_json.get("account_id", ""),
        "expired": cpa_json.get("expired", ""),
        "access_token": cpa_json.get("access_token", ""),
        "refresh_token": cpa_json.get("refresh_token", ""),
        "id_token": cpa_json.get("id_token", ""),
        "session_token": cpa_json.get("session_token", ""),
        "session": session_json,
    }


def run_workspace_join_protocol_flow(
    session: Any,
    session_info: dict[str, Any],
    *,
    config: dict[str, Any],
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    workspace_ids = parse_workspace_ids(config.get("workspace_ids"))
    result: dict[str, Any] = {
        "ok": False,
        "mode": "protocol",
        "workspace_ids": workspace_ids,
        "request_results": [],
        "cpa_export": None,
    }
    top_level_updates: dict[str, Any] = {}
    if not workspace_ids:
        result["error"] = "no workspace ids"
        return {"workspace_join": result}

    access_token = str(
        session_info.get("access_token")
        or session_info.get("accessToken")
        or ""
    ).strip()
    try:
        request_results = request_workspace_join_protocol(
            session,
            access_token=access_token,
            workspace_ids=workspace_ids,
            route=str(config.get("route") or "request"),
            accept_invite=_bool_config(config.get("accept_invite"), True),
            timeout=float(config.get("timeout") or 20.0),
            log=log,
        )
        result["request_results"] = request_results
        result["request_ok"] = any(bool(item.get("ok") or item.get("joined") or item.get("action_ok")) for item in request_results)
    except Exception as exc:
        result["error"] = f"workspace request failed: {exc}"
        return {"workspace_join": result}

    if not result.get("request_ok"):
        result["error"] = "workspace request failed"
        return {"workspace_join": result}

    workspace_id = _select_workspace_id_for_token_exchange(request_results, workspace_ids)
    timeout = float(config.get("timeout") or 20.0)
    exchanged_session: dict[str, Any] | None = None
    exchange_error: Exception | None = None

    try:
        exchange_candidate = exchange_workspace_token_protocol(
            session,
            workspace_id=workspace_id,
            timeout=timeout,
            log=log,
        )
        exchange_token = str(
            exchange_candidate.get("accessToken")
            or exchange_candidate.get("access_token")
            or ""
        ).strip()
        if _is_workspace_access_token(exchange_token, workspace_id):
            exchanged_session = exchange_candidate
            result["exchange_mode"] = "exchange_workspace_token"
        else:
            exchange_error = RuntimeError(
                "exchange_workspace_token 返回非 Workspace 上下文: "
                f"{_workspace_token_context(exchange_token)}"
            )
            _log(log, f"Workspace Join(protocol): {exchange_error}，回退 auth workspace/select")
    except Exception as exc:
        exchange_error = exc
        _log(log, f"Workspace Join(protocol): exchange_workspace_token 异常: {exc}，回退 auth workspace/select")

    if exchanged_session is None:
        try:
            exchanged_session = switch_workspace_session_protocol(
                session,
                session_info,
                workspace_id=workspace_id,
                access_token=access_token,
                timeout=timeout,
                log=log,
            )
            result["exchange_mode"] = "auth_workspace_select"
        except Exception as exc:
            if exchange_error is not None:
                result["error"] = (
                    f"exchange workspace token failed: {exchange_error}; "
                    f"auth workspace/select failed: {exc}"
                )
            else:
                result["error"] = f"exchange workspace token failed: {exc}"
            return {"workspace_join": result}

    exchanged_access_token = str(
        exchanged_session.get("accessToken")
        or exchanged_session.get("access_token")
        or ""
    ).strip()
    if exchanged_access_token:
        top_level_updates["access_token"] = exchanged_access_token
        top_level_updates["account_id"] = _account_id_from_token(exchanged_access_token)
    exchanged_session_token = str(
        exchanged_session.get("sessionToken")
        or exchanged_session.get("session_token")
        or ""
    ).strip()
    if exchanged_session_token:
        top_level_updates["session_token"] = exchanged_session_token
    top_level_updates["session"] = exchanged_session

    if (
        _bool_config(config.get("export_cpa_json"), True)
        or _bool_config(config.get("export_sub2api_json"), True)
    ):
        try:
            export_result = export_workspace_cpa_session_from_protocol(
                exchanged_session,
                workspace_id=workspace_id,
                output_dir=str(config.get("cpa_output_dir") or "").strip() or None,
                sub2api_output_dir=str(config.get("sub2api_output_dir") or "").strip() or None,
                export_cpa_json=_bool_config(config.get("export_cpa_json"), True),
                export_sub2api_json=_bool_config(config.get("export_sub2api_json"), True),
                log=log,
            )
            result["cpa_export"] = {
                key: value
                for key, value in export_result.items()
                if key not in {"access_token", "refresh_token", "id_token", "session_token", "session"}
            }
            for source_key, target_key in (
                ("access_token", "access_token"),
                ("refresh_token", "refresh_token"),
                ("id_token", "id_token"),
                ("session_token", "session_token"),
                ("account_id", "account_id"),
                ("expired", "expires_at"),
            ):
                value = export_result.get(source_key)
                if value not in (None, ""):
                    top_level_updates[target_key] = value
            top_level_updates["session"] = export_result.get("session") or exchanged_session
        except Exception as exc:
            result["error"] = f"session export failed: {exc}"
            result["cpa_export"] = {"ok": False, "error": str(exc)}
            return {"workspace_join": result}

    result["ok"] = True
    result["workspace_id"] = workspace_id
    top_level_updates["workspace_id"] = workspace_id
    return {"workspace_join": result, **top_level_updates}


def request_workspace_join_in_browser(
    page,
    *,
    access_token: str = "",
    workspace_ids: list[str],
    route: str = "request",
    interval_ms: int = 1500,
    max_retries: int = 3,
    retry_backoff_ms: int = 5000,
    log: Callable[[str], None] | None = None,
) -> list[dict[str, Any]]:
    _ensure_chatgpt_origin(page, log)
    fallback_token = str(access_token or "").strip()
    try:
        access_token = _fetch_access_token_from_page(page, log)
    except Exception as exc:
        _log(log, f"Workspace Join: page session fetch failed, using registration token if available: {exc}")
        access_token = fallback_token
    if not access_token:
        raise RuntimeError("缺少 ChatGPT access_token，无法发送 workspace join request")

    results: list[dict[str, Any]] = []
    device_id = str(uuid.uuid4())
    normalized_route = str(route or "request").strip() or "request"

    for index, ws_id in enumerate(workspace_ids):
        last_result: dict[str, Any] = {}
        for attempt in range(max(int(max_retries), 0) + 1):
            _log(
                log,
                f"Workspace Join: POST /accounts/{ws_id[:8]}/invites/{normalized_route} "
                f"(第 {attempt + 1} 次)",
            )
            result = page.evaluate(
                """
                async ({ wsId, route, token, deviceId }) => {
                  const response = await fetch(`/backend-api/accounts/${wsId}/invites/${route}`, {
                    method: "POST",
                    credentials: "include",
                    mode: "cors",
                    headers: {
                      accept: "*/*",
                      authorization: `Bearer ${token}`,
                      "content-type": "application/json",
                      "oai-device-id": deviceId,
                      "oai-language": navigator.language || "en-US",
                    },
                    body: "",
                  });
                  const text = await response.text().catch(() => "");
                  return {
                    ok: response.ok,
                    status: response.status,
                    url: response.url,
                    text: text.slice(0, 500),
                  };
                }
                """,
                {
                    "wsId": ws_id,
                    "route": normalized_route,
                    "token": access_token,
                    "deviceId": device_id,
                },
            )
            last_result = dict(result or {})
            last_result["workspace_id"] = ws_id
            if last_result.get("ok"):
                _log(log, f"Workspace Join: {ws_id[:8]} request 成功 HTTP {last_result.get('status')}")
                break
            if last_result.get("status") in (401, 403) and attempt < max(int(max_retries), 0):
                _log(log, "Workspace Join: accessToken rejected, refreshing session from page")
                try:
                    access_token = _fetch_access_token_from_page(page, log)
                except Exception as exc:
                    _log(log, f"Workspace Join: session refresh failed, retrying with previous token: {exc}")
            _log(
                log,
                f"Workspace Join: {ws_id[:8]} request 失败 HTTP {last_result.get('status')}: "
                f"{str(last_result.get('text') or '')[:180]}",
            )
            if attempt < max(int(max_retries), 0):
                time.sleep(max(int(retry_backoff_ms), 0) / 1000)
        results.append(last_result)
        if index < len(workspace_ids) - 1:
            time.sleep(max(int(interval_ms), 0) / 1000)
    return results


def open_workspace_invite_in_browser(
    page,
    invite_url: str,
    *,
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    url = str(invite_url or "").strip()
    if not url:
        return {"ok": False, "error": "empty invite url"}

    invite_workspace_id = _workspace_id_from_invite_url(url, [])
    _log(log, f"Workspace Join: open invite link wId={invite_workspace_id or '-'}")
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    try:
        page.wait_for_timeout(1000)
    except Exception:
        time.sleep(1)

    clicked = False
    clicked_text = ""
    try:
        click_result = page.evaluate(
            """
            () => {
              const visible = (el) => {
                if (!el) return false;
                const style = window.getComputedStyle(el);
                const rect = el.getBoundingClientRect();
                return style && style.display !== "none" && style.visibility !== "hidden" &&
                  rect.width > 0 && rect.height > 0;
              };
              const pattern = /加入工作空间|加入工作區|转至\\s*ChatGPT\\s*for\\s*Teachers|轉至\\s*ChatGPT\\s*for\\s*Teachers|Go to\\s*ChatGPT\\s*for\\s*Teachers|Join workspace|Accept invite|Accept invitation|Continue/i;
              const nodes = Array.from(document.querySelectorAll("button, a, [role='button']"));
              const target = nodes.find((el) => visible(el) && pattern.test(String(el.innerText || el.textContent || el.getAttribute("aria-label") || "")));
              if (!target) return { clicked: false, text: "", url: location.href };
              const text = String(target.innerText || target.textContent || target.getAttribute("aria-label") || "").trim();
              target.click();
              return { clicked: true, text, url: location.href };
            }
            """
        )
        clicked = bool((click_result or {}).get("clicked"))
        clicked_text = str((click_result or {}).get("text") or "")
    except Exception as exc:
        _log(log, f"Workspace Join: 邀请页按钮点击探测失败，继续观察页面: {exc}")

    if not clicked:
        last_candidates: list[str] = []
        last_error = ""
        click_script = """
            () => {
              const visible = (el) => {
                if (!el) return false;
                const style = window.getComputedStyle(el);
                const rect = el.getBoundingClientRect();
                return style && style.display !== "none" && style.visibility !== "hidden" &&
                  rect.width > 0 && rect.height > 0;
              };
              const textOf = (el) => String(
                el.innerText || el.textContent || el.getAttribute("aria-label") || ""
              ).replace(/\\s+/g, " ").trim();
              const pattern = /加入工作空间|加入工作區|转至\\s*ChatGPT\\s*for\\s*Teachers|轉至\\s*ChatGPT\\s*for\\s*Teachers|Go to\\s*ChatGPT\\s*for\\s*Teachers|ChatGPT\\s*for\\s*Teachers|Join workspace|Accept invite|Accept invitation|Continue/i;
              const nodes = Array.from(document.querySelectorAll("button, a, [role='button'], [role='link']"));
              const candidates = nodes
                .filter((el) => visible(el))
                .map((el) => textOf(el))
                .filter(Boolean)
                .slice(0, 12);
              const target = nodes.find((el) => visible(el) && pattern.test(textOf(el)));
              if (!target) return { clicked: false, text: "", candidates, url: location.href };
              const text = textOf(target);
              try { target.scrollIntoView({ block: "center", inline: "center" }); } catch (_) {}
              target.click();
              return { clicked: true, text, candidates, url: location.href };
            }
            """
        deadline = time.monotonic() + 30
        attempts = 0
        while attempts < 60 and time.monotonic() <= deadline:
            attempts += 1
            try:
                click_result = page.evaluate(click_script)
                clicked = bool((click_result or {}).get("clicked"))
                clicked_text = str((click_result or {}).get("text") or "")
                raw_candidates = (click_result or {}).get("candidates") or []
                if isinstance(raw_candidates, list):
                    last_candidates = [
                        str(item)[:80] for item in raw_candidates if str(item).strip()
                    ]
                if clicked:
                    break
            except Exception as exc:
                last_error = str(exc)
            if time.monotonic() > deadline:
                break
            try:
                page.wait_for_timeout(500)
            except Exception:
                time.sleep(0.5)
        if last_error and not clicked:
            _log(log, f"Workspace Join: invite button click probe failed: {last_error}")
        if last_candidates and not clicked:
            _log(log, f"Workspace Join: invite page button candidates: {last_candidates}")

    try:
        page.wait_for_timeout(2500 if clicked else 1200)
    except Exception:
        time.sleep(2.5 if clicked else 1.2)

    final_url = str(getattr(page, "url", "") or "")
    if clicked:
        _log(log, f"Workspace Join: 已点击邀请页按钮 {clicked_text or '-'}")
    if not clicked:
        _log(log, "Workspace Join: invite button not clicked; acceptance not confirmed")
    return {
        "ok": clicked,
        "invite_url": url,
        "clicked": clicked,
        "clicked_text": clicked_text,
        "final_url": final_url,
        "error": "" if clicked else "invite button not clicked",
    }


def _workspace_id_from_invite_url(invite_url: str, fallback_ids: list[str]) -> str:
    try:
        values = parse_qs(urlparse(str(invite_url or "")).query)
        for key in ("wId", "wid", "workspace_id", "workspaceId"):
            value = (values.get(key) or [""])[0]
            if value:
                return str(value)
    except Exception:
        pass
    return fallback_ids[0] if fallback_ids else ""


def run_workspace_join_flow(
    page,
    session_info: dict[str, Any],
    *,
    mailbox,
    mailbox_account: MailboxAccount | None,
    config: dict[str, Any],
    log: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    workspace_ids = parse_workspace_ids(config.get("workspace_ids"))
    if not workspace_ids:
        return {"workspace_join": {"ok": False, "error": "no workspace ids"}}

    result: dict[str, Any] = {
        "ok": False,
        "workspace_ids": workspace_ids,
        "request_results": [],
        "invite_url": "",
        "accept_result": None,
        "cpa_export": None,
    }
    top_level_updates: dict[str, Any] = {}

    before_ids = set()
    if mailbox is not None and mailbox_account is not None:
        try:
            before_ids = set(mailbox.get_current_ids(mailbox_account) or set())
            _log(log, f"Workspace Join: 邮箱邀请基线 before_ids={len(before_ids)}")
        except Exception as exc:
            _log(log, f"Workspace Join: 邮箱基线读取失败，继续等待新邮件: {exc}")
    else:
        _log(log, "Workspace Join: 缺少 mailbox 上下文，将只发送 request，不自动收邀请")

    try:
        request_results = request_workspace_join_in_browser(
            page,
            access_token=str(session_info.get("access_token") or ""),
            workspace_ids=workspace_ids,
            route=str(config.get("route") or "request"),
            interval_ms=_int_config(config.get("interval_ms"), 1500),
            max_retries=_int_config(config.get("max_retries"), 3),
            retry_backoff_ms=_int_config(config.get("retry_backoff_ms"), 5000),
            log=log,
        )
        result["request_results"] = request_results
        result["request_ok"] = all(bool(item.get("ok")) for item in request_results)
    except Exception as exc:
        result["error"] = f"workspace request failed: {exc}"
        return {"workspace_join": result}

    if not result.get("request_ok"):
        result["error"] = "workspace request failed"
        return {"workspace_join": result}

    if not _bool_config(config.get("accept_invite"), True):
        result["ok"] = True
        return {"workspace_join": result}

    if mailbox is None or mailbox_account is None:
        result["ok"] = True
        result["warning"] = "mailbox context missing; invite acceptance skipped"
        return {"workspace_join": result}

    try:
        timeout = _int_config(config.get("invite_timeout"), 240)
        _log(log, f"Workspace Join: 等待邀请邮件 k12-invite，timeout={timeout}s")
        invite_url = mailbox.wait_for_link(
            mailbox_account,
            keyword="k12-invite",
            timeout=timeout,
            before_ids=before_ids or None,
        )
        result["invite_url"] = str(invite_url or "")
    except Exception as exc:
        result["error"] = f"wait invite failed: {exc}"
        return {"workspace_join": result}

    accept_result = open_workspace_invite_in_browser(page, result["invite_url"], log=log)
    result["accept_result"] = accept_result
    result["ok"] = bool(accept_result.get("ok"))

    if result.get("ok") and (
        _bool_config(config.get("export_cpa_json"), True)
        or _bool_config(config.get("export_sub2api_json"), True)
    ):
        workspace_id = _workspace_id_from_invite_url(result["invite_url"], workspace_ids)
        try:
            _log(log, "Workspace Join: start switching workspace and exporting CPA/Sub2Api JSON")
            export_result = export_workspace_cpa_session_from_browser(
                page,
                workspace_id=workspace_id,
                output_dir=str(config.get("cpa_output_dir") or "").strip() or None,
                sub2api_output_dir=str(config.get("sub2api_output_dir") or "").strip() or None,
                export_cpa_json=_bool_config(config.get("export_cpa_json"), True),
                export_sub2api_json=_bool_config(config.get("export_sub2api_json"), True),
                log=log,
            )
            if not isinstance(export_result, dict) or not export_result.get("ok"):
                raise RuntimeError(f"unexpected export result: {export_result}")
            result["cpa_export"] = {
                key: value
                for key, value in export_result.items()
                if key not in {"access_token", "refresh_token", "id_token", "session_token"}
            }
            for source_key, target_key in (
                ("access_token", "access_token"),
                ("refresh_token", "refresh_token"),
                ("id_token", "id_token"),
                ("session_token", "session_token"),
                ("account_id", "account_id"),
                ("expired", "expires_at"),
            ):
                value = export_result.get(source_key)
                if value not in (None, ""):
                    top_level_updates[target_key] = value
            if workspace_id:
                top_level_updates["workspace_id"] = workspace_id
        except Exception as exc:
            error = f"session export failed: {exc}"
            result["cpa_export"] = {"ok": False, "error": str(exc)}
            result["ok"] = False
            result["error"] = error
            _log(log, f"Workspace Join: {error}")

    return {"workspace_join": result, **top_level_updates}
