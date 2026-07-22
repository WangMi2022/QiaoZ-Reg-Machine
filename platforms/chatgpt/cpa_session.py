from __future__ import annotations

import base64
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .constants import CHATGPT_APP, CODEX_CLIENT_ID


def _first_text(*values: Any) -> str:
    for value in values:
        if isinstance(value, str) and value.strip():
            return value.strip()
        if value not in (None, "") and not isinstance(value, (dict, list, tuple, set)):
            text = str(value).strip()
            if text:
                return text
    return ""


def _as_dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _base64url_json(value: dict[str, Any]) -> str:
    raw = json.dumps(value, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def parse_jwt_payload(token: str | None) -> dict[str, Any]:
    text = str(token or "").strip()
    parts = text.split(".")
    if len(parts) < 2:
        return {}
    payload = parts[1]
    payload += "=" * (-len(payload) % 4)
    try:
        decoded = base64.urlsafe_b64decode(payload.encode("ascii"))
        data = json.loads(decoded.decode("utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _openai_auth(payload: dict[str, Any]) -> dict[str, Any]:
    return _as_dict(payload.get("https://api.openai.com/auth"))


def _openai_profile(payload: dict[str, Any]) -> dict[str, Any]:
    return _as_dict(payload.get("https://api.openai.com/profile"))


def _normalize_timestamp(value: Any) -> str:
    if value in (None, ""):
        return ""
    try:
        if isinstance(value, datetime):
            dt = value
        elif isinstance(value, (int, float)):
            number = float(value)
            dt = datetime.fromtimestamp(number / 1000 if number > 1e11 else number, tz=timezone.utc)
        else:
            dt = datetime.fromisoformat(str(value).strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    except Exception:
        return ""


def _epoch_seconds(value: Any) -> int:
    if value in (None, ""):
        return 0
    try:
        if isinstance(value, (int, float)):
            number = float(value)
            return int(number / 1000 if number > 1e11 else number)
        parsed = datetime.fromisoformat(str(value).strip().replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return int(parsed.timestamp())
    except Exception:
        return 0


def build_synthetic_codex_id_token(
    *,
    email: str = "",
    account_id: str = "",
    plan_type: str = "",
    user_id: str = "",
    expires_at: str = "",
) -> str:
    if not account_id:
        return ""
    now = int(datetime.now(tz=timezone.utc).timestamp())
    auth_info: dict[str, Any] = {"chatgpt_account_id": account_id}
    if plan_type:
        auth_info["chatgpt_plan_type"] = plan_type
    if user_id:
        auth_info["chatgpt_user_id"] = user_id
        auth_info["user_id"] = user_id
    payload: dict[str, Any] = {
        "iat": now,
        "exp": _epoch_seconds(expires_at) or now + 90 * 24 * 60 * 60,
        "https://api.openai.com/auth": auth_info,
    }
    if email:
        payload["email"] = email
    return f"{_base64url_json({'alg': 'none', 'typ': 'JWT', 'cpa_synthetic': True})}.{_base64url_json(payload)}."


def convert_chatgpt_session_to_cpa_json(
    session: dict[str, Any],
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    if not isinstance(session, dict):
        raise ValueError("session must be a JSON object")

    token = _as_dict(session.get("token"))
    credentials = _as_dict(session.get("credentials"))
    provider_data = _as_dict(session.get("providerSpecificData"))
    account = _as_dict(session.get("account"))
    user = _as_dict(session.get("user"))

    access_token = _first_text(
        session.get("accessToken"),
        session.get("access_token"),
        token.get("accessToken"),
        token.get("access_token"),
        credentials.get("accessToken"),
        credentials.get("access_token"),
    )
    if not access_token:
        raise ValueError("missing accessToken")

    session_token = _first_text(
        session.get("sessionToken"),
        session.get("session_token"),
        token.get("sessionToken"),
        token.get("session_token"),
        credentials.get("session_token"),
    )
    refresh_token = _first_text(
        session.get("refreshToken"),
        session.get("refresh_token"),
        token.get("refreshToken"),
        token.get("refresh_token"),
        credentials.get("refresh_token"),
    )
    input_id_token = _first_text(
        session.get("idToken"),
        session.get("id_token"),
        token.get("idToken"),
        token.get("id_token"),
        credentials.get("id_token"),
    )

    payload = parse_jwt_payload(access_token)
    id_payload = parse_jwt_payload(input_id_token)
    auth = _openai_auth(payload)
    id_auth = _openai_auth(id_payload)
    profile = _openai_profile(payload)

    expires_at = _first_text(
        _normalize_timestamp(payload.get("exp")),
        _normalize_timestamp(session.get("expires")),
        _normalize_timestamp(session.get("expiresAt")),
        _normalize_timestamp(session.get("expired")),
        _normalize_timestamp(session.get("expires_at")),
    )
    email = _first_text(
        user.get("email"),
        session.get("email"),
        credentials.get("email"),
        provider_data.get("email"),
        profile.get("email"),
        id_payload.get("email"),
        payload.get("email"),
    )
    account_id = _first_text(
        account.get("id"),
        session.get("account_id"),
        session.get("chatgptAccountId"),
        provider_data.get("chatgptAccountId"),
        provider_data.get("chatgpt_account_id"),
        credentials.get("chatgpt_account_id"),
        auth.get("chatgpt_account_id"),
        id_auth.get("chatgpt_account_id"),
        session.get("id") if session.get("provider") == "codex" else "",
    )
    user_id = _first_text(
        user.get("id"),
        session.get("user_id"),
        session.get("chatgptUserId"),
        provider_data.get("chatgptUserId"),
        provider_data.get("chatgpt_user_id"),
        auth.get("chatgpt_user_id"),
        auth.get("user_id"),
        id_auth.get("chatgpt_user_id"),
        id_auth.get("user_id"),
    )
    plan_type = _first_text(
        account.get("planType"),
        account.get("plan_type"),
        session.get("planType"),
        session.get("plan_type"),
        provider_data.get("chatgptPlanType"),
        provider_data.get("chatgpt_plan_type"),
        credentials.get("plan_type"),
        auth.get("chatgpt_plan_type"),
        id_auth.get("chatgpt_plan_type"),
    )
    synthetic_id_token = ""
    if not input_id_token:
        synthetic_id_token = build_synthetic_codex_id_token(
            email=email,
            account_id=account_id,
            plan_type=plan_type,
            user_id=user_id,
            expires_at=expires_at,
        )
    id_token = input_id_token or synthetic_id_token
    exported_at = _normalize_timestamp(now or datetime.now(tz=timezone.utc))
    name = _first_text(email, "ChatGPT Account")

    data = {
        "type": "codex",
        "account_id": account_id,
        "chatgpt_account_id": account_id,
        "email": email,
        "name": name,
        "plan_type": plan_type,
        "chatgpt_plan_type": plan_type,
        "id_token": id_token,
        "id_token_synthetic": True if synthetic_id_token else None,
        "access_token": access_token,
        "refresh_token": refresh_token or "",
        "session_token": session_token,
        "last_refresh": exported_at,
        "expired": expires_at,
        "disabled": True if session.get("disabled") else None,
    }
    return {key: value for key, value in data.items() if value is not None}


def convert_chatgpt_session_to_sub2api_json(
    session: dict[str, Any],
    *,
    workspace_id: str = "",
) -> dict[str, Any]:
    """把当前 ChatGPT NextAuth session 转成 Sub2Api 账号 JSON。"""
    cpa_json = convert_chatgpt_session_to_cpa_json(session)
    token = _as_dict(session.get("token"))
    credentials = _as_dict(session.get("credentials"))
    access_token = str(cpa_json.get("access_token") or "")
    payload = parse_jwt_payload(access_token)
    client_id = _first_text(
        session.get("client_id"),
        session.get("clientId"),
        token.get("client_id"),
        token.get("clientId"),
        credentials.get("client_id"),
        credentials.get("clientId"),
        payload.get("client_id"),
        CODEX_CLIENT_ID,
    )
    expires_at_unix = _epoch_seconds(cpa_json.get("expired"))
    organization_id = _first_text(
        workspace_id,
        session.get("workspace_id"),
        session.get("workspaceId"),
        _openai_auth(payload).get("organization_id"),
    )
    return {
        "proxies": [],
        "accounts": [
            {
                "name": _first_text(cpa_json.get("email"), "ChatGPT Account"),
                "platform": "openai",
                "type": "oauth",
                "credentials": {
                    "access_token": access_token,
                    "chatgpt_account_id": str(cpa_json.get("chatgpt_account_id") or cpa_json.get("account_id") or ""),
                    "chatgpt_user_id": "",
                    "client_id": client_id,
                    "expires_at": expires_at_unix,
                    "expires_in": 863999,
                    "model_mapping": {
                        "gpt-5.1": "gpt-5.1",
                        "gpt-5.1-codex": "gpt-5.1-codex",
                        "gpt-5.1-codex-max": "gpt-5.1-codex-max",
                        "gpt-5.1-codex-mini": "gpt-5.1-codex-mini",
                        "gpt-5.2": "gpt-5.2",
                        "gpt-5.2-codex": "gpt-5.2-codex",
                    },
                    "organization_id": organization_id,
                    "refresh_token": str(cpa_json.get("refresh_token") or ""),
                },
                "extra": {},
                "concurrency": 10,
                "priority": 1,
                "rate_multiplier": 1,
                "auto_pause_on_expired": True,
            }
        ],
    }


def _sanitize_file_token(value: str, fallback: str = "chatgpt-session") -> str:
    base = _first_text(value, fallback)
    base = re.sub(r"[^A-Za-z0-9]+", "-", base).strip("-").lower()
    return (base or fallback)[:80]


def _timestamp_token(now: datetime | None = None) -> str:
    dt = now or datetime.now(tz=timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%d_%H-%M-%S")


def save_cpa_json_locally(
    cpa_json: dict[str, Any],
    *,
    email: str = "",
    output_dir: str | Path | None = None,
    now: datetime | None = None,
) -> Path:
    target_dir = Path(output_dir) if output_dir is not None else Path("data") / "cpa_exports"
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{_sanitize_file_token(email or str(cpa_json.get('email') or 'chatgpt-session'))}_{_timestamp_token(now)}.json"
    path = target_dir / filename
    path.write_text(json.dumps(cpa_json, ensure_ascii=False, indent=2), encoding="utf-8")
    return path.resolve()


def save_sub2api_json_locally(
    sub2api_json: dict[str, Any],
    *,
    email: str = "",
    output_dir: str | Path | None = None,
    now: datetime | None = None,
) -> Path:
    target_dir = Path(output_dir) if output_dir is not None else Path("data") / "sub2api_exports"
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{_sanitize_file_token(email or 'chatgpt-session')}_{_timestamp_token(now)}_sub2api.json"
    path = target_dir / filename
    path.write_text(json.dumps(sub2api_json, ensure_ascii=False, indent=2), encoding="utf-8")
    return path.resolve()


def _read_json_body_from_page(page) -> dict[str, Any]:
    text = page.evaluate(
        """
        () => {
          const pre = document.querySelector("pre");
          return String((pre && pre.innerText) || document.body.innerText || "");
        }
        """
    )
    data = json.loads(str(text or "").strip())
    if not isinstance(data, dict):
        raise ValueError("session page did not return a JSON object")
    return data


def _profile_workspace_text(page, timeout_ms: int, workspace_id: str = "") -> str:
    page.wait_for_function(
        """
        ({ workspaceId }) => {
          const el = document.querySelector('[data-testid="accounts-profile-button"]');
          const text = String((el && (el.innerText || el.textContent || el.getAttribute("aria-label"))) || "");
          const target = String(workspaceId || "").trim().toLowerCase();
          const lower = text.toLowerCase();
          return !/Personal|个人帐户|个人账户/.test(text) &&
            ((target && lower.includes(target)) || /Workspace|工作空间|工作區/i.test(text));
        }
        """,
        arg={"workspaceId": str(workspace_id or "").strip()},
        timeout=timeout_ms,
    )
    text = page.evaluate(
        """
        () => {
          const el = document.querySelector('[data-testid="accounts-profile-button"]');
          return String((el && (el.innerText || el.textContent || el.getAttribute("aria-label"))) || "").trim();
        }
        """
    )
    return str(text or "").strip()


def _looks_like_navigation_interrupt(exc: Exception) -> bool:
    message = str(exc).lower()
    return any(
        token in message
        for token in (
            "execution context was destroyed",
            "most likely because of a navigation",
            "navigation",
            "frame was detached",
            "context was destroyed",
        )
    )


_PROFILE_MENU_TARGET_SCRIPT = """
() => {
  // PROFILE_MENU_TARGET
  const textOf = (el) => String(
    el && (el.innerText || el.textContent || el.getAttribute("aria-label")) || ""
  ).replace(/\\s+/g, " ").trim();
  const visible = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" &&
      rect.width > 0 && rect.height > 0;
  };
  const target = document.querySelector('[data-testid="accounts-profile-button"]');
  if (!visible(target)) {
    return { ok: false, summary: "profile button not visible" };
  }
  try { target.scrollIntoView({ block: "center", inline: "center" }); } catch (_) {}
  const rect = target.getBoundingClientRect();
  return {
    ok: true,
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    text: textOf(target),
  };
}
"""


_ACCOUNT_SUBMENU_TARGET_SCRIPT = """
() => {
  // ACCOUNT_SUBMENU_TARGET
  const textOf = (el) => String(
    el && (el.innerText || el.textContent || el.getAttribute("aria-label")) || ""
  ).replace(/\\s+/g, " ").trim();
  const visible = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" &&
      rect.width > 0 && rect.height > 0;
  };
  const accountPattern = /Personal|Account|Free|Plus|Pro|Team|Enterprise|\\u4e2a\\u4eba\\u5e10\\u6237|\\u4e2a\\u4eba\\u8d26\\u6237|\\u5e10\\u6237|\\u8d26\\u6237/i;
  const excludedPattern = /^Help\\b|\\u5e2e\\u52a9|Settings|\\u8bbe\\u7f6e/i;
  const items = Array.from(document.querySelectorAll(
    '[role="menuitem"][data-has-submenu], [role="menuitem"][aria-haspopup="menu"]'
  )).filter(visible);
  const accountItems = items.filter((item) => !excludedPattern.test(textOf(item)));
  const target = accountItems.find((item) => accountPattern.test(textOf(item))) ||
    accountItems.find((item) => item.querySelector('[data-testid="menu-item-submenu-chevron"]'));
  const candidates = items.map(textOf).filter(Boolean).slice(0, 8);
  if (!target) {
    return { ok: false, summary: `account submenu not visible; candidates=${JSON.stringify(candidates)}` };
  }
  try { target.scrollIntoView({ block: "center", inline: "center" }); } catch (_) {}
  const rect = target.getBoundingClientRect();
  return {
    ok: true,
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    text: textOf(target),
  };
}
"""


_WORKSPACE_RADIO_TARGET_SCRIPT = """
() => {
  // WORKSPACE_RADIO_TARGET
  const textOf = (el) => String(
    el && (el.innerText || el.textContent || el.getAttribute("aria-label")) || ""
  ).replace(/\\s+/g, " ").trim();
  const visible = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" &&
      rect.width > 0 && rect.height > 0;
  };
  const workspacePattern = /Workspace|\\u5de5\\u4f5c\\u7a7a\\u95f4|\\u5de5\\u4f5c\\u533a/i;
  const targetWorkspace = String(window.__codexTargetWorkspaceName || "").trim().toLowerCase();
  const items = Array.from(document.querySelectorAll('[role="menuitemradio"]')).filter(visible);
  const target = (targetWorkspace && items.find((item) => item.getAttribute("aria-checked") === "false" && textOf(item).toLowerCase().includes(targetWorkspace))) ||
    (targetWorkspace && items.find((item) => textOf(item).toLowerCase().includes(targetWorkspace))) ||
    items.find((item) => item.getAttribute("aria-checked") === "false" && workspacePattern.test(textOf(item))) ||
    items.find((item) => workspacePattern.test(textOf(item))) ||
    items.find((item) => item.getAttribute("aria-checked") === "false");
  const candidates = items.map(textOf).filter(Boolean).slice(0, 12);
  if (!target) {
    return { ok: false, summary: `workspace radio not visible; candidates=${JSON.stringify(candidates)}` };
  }
  try { target.scrollIntoView({ block: "center", inline: "center" }); } catch (_) {}
  const rect = target.getBoundingClientRect();
  return {
    ok: true,
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    text: textOf(target),
  };
}
"""


_WORKSPACE_READY_TARGET_SCRIPT = """
() => {
  // WORKSPACE_READY_TARGET
  const textOf = (el) => String(
    el && (el.innerText || el.textContent || el.getAttribute("aria-label")) || ""
  ).replace(/\\s+/g, " ").trim();
  const visible = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" &&
      rect.width > 0 && rect.height > 0;
  };
  const targetWorkspace = String(window.__codexTargetWorkspaceName || "").trim().toLowerCase();
  const profile = document.querySelector('[data-testid="accounts-profile-button"]');
  const profileText = textOf(profile);
  const profileLower = profileText.toLowerCase();
  if (visible(profile) &&
    !/Personal|\\u4e2a\\u4eba\\u5e10\\u6237|\\u4e2a\\u4eba\\u8d26\\u6237/.test(profileText) &&
    ((targetWorkspace && profileLower.includes(targetWorkspace)) || /Workspace|\\u5de5\\u4f5c\\u7a7a\\u95f4|\\u5de5\\u4f5c\\u533a/i.test(profileText))) {
    return { ok: true, source: "profile", text: profileText };
  }
  const welcomePattern = /Welcome\\s+to\\s+.+\\s+workspace/i;
  const nodes = Array.from(document.querySelectorAll("div, main, section, h1, h2, p, [role='status']"));
  const target = nodes.find((el) => visible(el) && welcomePattern.test(textOf(el)));
  if (target) {
    return { ok: true, source: "welcome", text: textOf(target) };
  }
  const candidates = nodes
    .filter((el) => visible(el))
    .map(textOf)
    .filter((text) => text && (/Workspace|Welcome/i.test(text) || (targetWorkspace && text.toLowerCase().includes(targetWorkspace))))
    .slice(0, 8);
  return { ok: false, summary: `workspace ready signal not visible; candidates=${JSON.stringify(candidates)}` };
}
"""


def _safe_log(log, message: str) -> None:
    if callable(log):
        try:
            log(message)
        except Exception:
            pass


def _page_wait(page, ms: int) -> None:
    try:
        page.wait_for_timeout(int(ms))
    except Exception:
        time.sleep(max(int(ms), 0) / 1000)


def _set_target_workspace_name(page, workspace_id: str = "") -> None:
    if not hasattr(page, "mouse"):
        return
    try:
        page.evaluate(
            "name => { window.__codexTargetWorkspaceName = String(name || '').trim(); }",
            str(workspace_id or "").strip(),
        )
    except Exception:
        pass


def _remaining_ms(deadline: float, minimum: int = 1000) -> int:
    return max(int(minimum), int((deadline - time.monotonic()) * 1000))


def _wait_for_dom_target(
    page,
    script: str,
    *,
    label: str,
    timeout_ms: int,
) -> dict[str, Any] | None:
    deadline = time.monotonic() + max(int(timeout_ms), 1) / 1000
    last_summary = ""
    while time.monotonic() <= deadline:
        try:
            result = page.evaluate(script)
        except Exception as exc:
            if _looks_like_navigation_interrupt(exc):
                raise
            last_summary = str(exc)[:200]
            result = None

        if isinstance(result, dict) and result.get("ok"):
            return result
        if isinstance(result, dict):
            last_summary = str(result.get("summary") or result)[:240]
        _page_wait(page, 150)

    if last_summary:
        return {"ok": False, "summary": f"{label}: {last_summary}"}
    return None


def _click_dom_target(page, target: dict[str, Any], *, label: str, log=None) -> None:
    mouse = getattr(page, "mouse", None)
    if mouse is None or not hasattr(mouse, "click"):
        raise RuntimeError("page.mouse.click is not available")
    x = float(target.get("x"))
    y = float(target.get("y"))
    mouse.click(x, y)
    _safe_log(log, f"Workspace Join: clicked {label}: {target.get('text') or '-'}")


def _wait_for_clickable_dom_target(
    page,
    script: str,
    *,
    label: str,
    timeout_ms: int,
    log=None,
) -> dict[str, Any]:
    mouse = getattr(page, "mouse", None)
    if mouse is None or not hasattr(mouse, "click"):
        raise RuntimeError("page.mouse.click is not available")

    result = _wait_for_dom_target(page, script, label=label, timeout_ms=timeout_ms)
    if isinstance(result, dict) and result.get("ok"):
        _click_dom_target(page, result, label=label, log=log)
        return result
    last_summary = str((result or {}).get("summary") if isinstance(result, dict) else result or "")[:240]

    raise RuntimeError(f"timed out waiting for {label}: {last_summary}")


def _move_mouse_to_target(page, target: dict[str, Any]) -> None:
    mouse = getattr(page, "mouse", None)
    if mouse is None or not hasattr(mouse, "move"):
        return
    try:
        mouse.move(float(target.get("x")), float(target.get("y")))
    except Exception:
        pass


def _click_until_next_dom_target(
    page,
    *,
    click_script: str,
    next_script: str,
    click_label: str,
    next_label: str,
    timeout_ms: int,
    log=None,
    move_after_click: bool = False,
    post_click_wait_ms: int = 250,
) -> dict[str, Any]:
    mouse = getattr(page, "mouse", None)
    if mouse is None or not hasattr(mouse, "click"):
        raise RuntimeError("page.mouse.click is not available")

    deadline = time.monotonic() + max(int(timeout_ms), 1) / 1000
    attempts = 0
    last_summary = ""

    while time.monotonic() <= deadline:
        next_probe_timeout = min(max(int((deadline - time.monotonic()) * 1000), 1), 350)
        next_target = _wait_for_dom_target(
            page,
            next_script,
            label=next_label,
            timeout_ms=next_probe_timeout,
        )
        if isinstance(next_target, dict) and next_target.get("ok"):
            next_target["clickAttempts"] = attempts
            return next_target
        if isinstance(next_target, dict):
            last_summary = str(next_target.get("summary") or next_target)[:240]

        click_timeout = min(max(int((deadline - time.monotonic()) * 1000), 1), 700)
        click_target = _wait_for_dom_target(
            page,
            click_script,
            label=click_label,
            timeout_ms=click_timeout,
        )
        if not isinstance(click_target, dict) or not click_target.get("ok"):
            last_summary = str((click_target or {}).get("summary") if isinstance(click_target, dict) else click_target or "")[:240]
            _safe_log(log, f"Workspace Join: {click_label} not visible; keep waiting for {next_label}")
            _page_wait(page, 250)
            continue

        attempts += 1
        _click_dom_target(page, click_target, label=click_label, log=log)
        if move_after_click:
            _move_mouse_to_target(page, click_target)
        _page_wait(page, post_click_wait_ms)

        next_timeout = min(max(int((deadline - time.monotonic()) * 1000), 1), 900)
        next_target = _wait_for_dom_target(
            page,
            next_script,
            label=next_label,
            timeout_ms=next_timeout,
        )
        if isinstance(next_target, dict) and next_target.get("ok"):
            next_target["clickAttempts"] = attempts
            return next_target
        if isinstance(next_target, dict):
            last_summary = str(next_target.get("summary") or next_target)[:240]
        _safe_log(log, f"Workspace Join: {next_label} not visible after {click_label} click, retrying")

    raise RuntimeError(
        f"timed out waiting for {next_label} after clicking {click_label}: {last_summary}"
    )


def _wait_workspace_ready_after_click(page, timeout_ms: int) -> dict[str, Any]:
    ready = _wait_for_dom_target(
        page,
        _WORKSPACE_READY_TARGET_SCRIPT,
        label="workspace ready signal",
        timeout_ms=timeout_ms,
    )
    if isinstance(ready, dict) and ready.get("ok"):
        return ready
    summary = str((ready or {}).get("summary") if isinstance(ready, dict) else ready or "")[:240]
    raise RuntimeError(f"timed out waiting for workspace ready signal: {summary}")


def _recover_workspace_ready_after_navigation(
    page,
    *,
    workspace_id: str = "",
    timeout_ms: int = 45000,
) -> dict[str, Any]:
    _set_target_workspace_name(page, workspace_id)
    try:
        ready = _wait_workspace_ready_after_click(page, int(timeout_ms))
        return {
            "ok": True,
            "workspaceId": str(workspace_id or "").strip(),
            "selectedText": "",
            "profileText": str(ready.get("text") or ""),
            "readySource": str(ready.get("source") or ""),
            "navigationRecovered": True,
        }
    except Exception:
        profile_text = _profile_workspace_text(page, int(timeout_ms), workspace_id=workspace_id)
        return {
            "ok": True,
            "workspaceId": str(workspace_id or "").strip(),
            "selectedText": "",
            "profileText": profile_text,
            "readySource": "profile",
            "navigationRecovered": True,
        }


def _wait_profile_workspace_after_click(page, timeout_ms: int, workspace_id: str = "") -> str:
    last_exc: Exception | None = None
    for _attempt in range(2):
        try:
            return _profile_workspace_text(page, int(timeout_ms), workspace_id=workspace_id)
        except Exception as exc:
            last_exc = exc
            if not _looks_like_navigation_interrupt(exc):
                raise
            _page_wait(page, 1000)
    if last_exc is not None:
        raise last_exc
    return ""


def _switch_workspace_via_profile_menu_stepwise(
    page,
    *,
    workspace_id: str = "",
    timeout_ms: int = 45000,
    log=None,
) -> dict[str, Any]:
    deadline = time.monotonic() + max(int(timeout_ms), 1) / 1000
    _set_target_workspace_name(page, workspace_id)
    _click_until_next_dom_target(
        page,
        click_script=_PROFILE_MENU_TARGET_SCRIPT,
        next_script=_ACCOUNT_SUBMENU_TARGET_SCRIPT,
        click_label="profile button",
        next_label="account submenu",
        timeout_ms=_remaining_ms(deadline),
        log=log,
        post_click_wait_ms=300,
    )
    workspace = _click_until_next_dom_target(
        page,
        click_script=_ACCOUNT_SUBMENU_TARGET_SCRIPT,
        next_script=_WORKSPACE_RADIO_TARGET_SCRIPT,
        click_label="account submenu",
        next_label="workspace radio item",
        timeout_ms=_remaining_ms(deadline),
        log=log,
        move_after_click=True,
        post_click_wait_ms=350,
    )
    ready = _click_until_next_dom_target(
        page,
        click_script=_WORKSPACE_RADIO_TARGET_SCRIPT,
        next_script=_WORKSPACE_READY_TARGET_SCRIPT,
        click_label="workspace radio item",
        next_label="workspace ready signal",
        timeout_ms=_remaining_ms(deadline),
        log=log,
        post_click_wait_ms=800,
    )
    if not ready.get("text"):
        ready = _wait_workspace_ready_after_click(page, _remaining_ms(deadline, minimum=3000))
    return {
        "ok": True,
        "workspaceId": str(workspace_id or "").strip(),
        "selectedText": str(workspace.get("text") or ""),
        "profileText": str(ready.get("text") or ""),
        "readySource": str(ready.get("source") or ""),
        "stepwise": True,
    }


def switch_chatgpt_workspace_via_profile_menu(
    page,
    *,
    workspace_id: str = "",
    timeout_ms: int = 45000,
    log=None,
) -> dict[str, Any]:
    page.goto(f"{CHATGPT_APP}/", wait_until="domcontentloaded", timeout=60000)
    _set_target_workspace_name(page, workspace_id)
    try:
        existing_profile_text = _profile_workspace_text(page, min(int(timeout_ms), 2500), workspace_id=workspace_id)
    except Exception:
        existing_profile_text = ""
    if existing_profile_text:
        result = {
            "ok": True,
            "workspaceId": str(workspace_id or "").strip(),
            "selectedText": "",
            "profileText": existing_profile_text,
            "alreadyWorkspace": True,
        }
        if callable(log):
            try:
                log(f"Workspace Join: already in workspace {existing_profile_text}")
            except Exception:
                pass
        return result
    try:
        result = _switch_workspace_via_profile_menu_stepwise(
            page,
            workspace_id=workspace_id,
            timeout_ms=timeout_ms,
            log=log,
        )
        if isinstance(result, dict) and result.get("ok"):
            if callable(log):
                try:
                    log(
                        "Workspace Join: switched profile menu to "
                        f"{result.get('profileText') or result.get('selectedText') or workspace_id}"
                    )
                except Exception:
                    pass
            return result
    except Exception as stepwise_exc:
        if _looks_like_navigation_interrupt(stepwise_exc):
            result = _recover_workspace_ready_after_navigation(
                page,
                workspace_id=workspace_id,
                timeout_ms=timeout_ms,
            )
            if callable(log):
                try:
                    log(
                        "Workspace Join: switched profile menu to "
                        f"{result.get('profileText') or result.get('selectedText') or workspace_id}"
                    )
                except Exception:
                    pass
            return result
        _safe_log(log, f"Workspace Join: stepwise profile menu switch failed, fallback: {stepwise_exc}")
    try:
        result = page.evaluate(
            """
            async ({ workspaceId, timeoutMs }) => {
              const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
              const text = (el) => String(el?.innerText || el?.textContent || el?.getAttribute?.("aria-label") || "").trim();
              const visible = (el) => {
                if (!el) return false;
                const style = window.getComputedStyle(el);
                const rect = el.getBoundingClientRect();
                return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
              };
              const fire = (el, type) => {
                el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
              };
              const clickLikeUser = (el) => {
                for (const type of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
                  fire(el, type);
                }
              };
              const waitFor = async (fn, label) => {
                const end = Date.now() + timeoutMs;
                let last;
                while (Date.now() < end) {
                  last = fn();
                  if (last) return last;
                  await sleep(150);
                }
                throw new Error(`Timed out waiting for ${label}`);
              };
              const profileButton = () => document.querySelector('[data-testid="accounts-profile-button"]');

              const profile = await waitFor(() => {
                const candidate = profileButton();
                return visible(candidate) ? candidate : null;
              }, "profile button");
              clickLikeUser(profile);

              const submenuTrigger = await waitFor(() => {
                const items = Array.from(document.querySelectorAll('[role="menuitem"][data-has-submenu], [role="menuitem"][aria-haspopup="menu"]')).filter(visible);
                return items.find((item) => /Personal|Account|帐户|账户/.test(text(item))) || items[0] || null;
              }, "account submenu");
              clickLikeUser(submenuTrigger);
              fire(submenuTrigger, "mousemove");
              await sleep(350);

              const radioItems = await waitFor(() => {
                const items = Array.from(document.querySelectorAll('[role="menuitemradio"]')).filter(visible);
                return items.length ? items : null;
              }, "workspace radio items");
              const targetName = String(workspaceId || "").trim().toLowerCase();
              const target = (targetName && radioItems.find((item) => item.getAttribute("aria-checked") === "false" && text(item).toLowerCase().includes(targetName))) ||
                (targetName && radioItems.find((item) => text(item).toLowerCase().includes(targetName))) ||
                radioItems.find((item) => item.getAttribute("aria-checked") === "false" && /Workspace|工作空间|工作區/i.test(text(item))) ||
                radioItems.find((item) => item.getAttribute("aria-checked") === "false") ||
                radioItems.find((item) => /Workspace|工作空间|工作區/i.test(text(item)));
              if (!target) {
                throw new Error("No selectable workspace item found");
              }
              const selectedText = text(target);
              clickLikeUser(target);

              const profileText = await waitFor(() => {
                const current = profileButton();
                const currentText = text(current);
                if (!currentText) return "";
                if (selectedText && currentText.includes(selectedText)) return currentText;
                if (targetName && currentText.toLowerCase().includes(targetName) && !/Personal|个人帐户|个人账户/.test(currentText)) return currentText;
                if (/Workspace|工作空间|工作區/i.test(currentText) && !/Personal|个人帐户|个人账户/.test(currentText)) return currentText;
                return "";
              }, "profile button workspace text");
              return { ok: true, workspaceId, selectedText, profileText };
            }
            """,
            {"workspaceId": str(workspace_id or "").strip(), "timeoutMs": int(timeout_ms)},
        )
    except Exception as exc:
        if not _looks_like_navigation_interrupt(exc):
            raise
        profile_text = _profile_workspace_text(page, int(timeout_ms), workspace_id=workspace_id)
        result = {
            "ok": True,
            "workspaceId": str(workspace_id or "").strip(),
            "selectedText": "",
            "profileText": profile_text,
            "navigationRecovered": True,
        }
    if not isinstance(result, dict) or not result.get("ok"):
        raise RuntimeError(f"workspace switch failed: {result}")
    if callable(log):
        try:
            log(f"Workspace Join: switched profile menu to {result.get('profileText') or result.get('selectedText') or workspace_id}")
        except Exception:
            pass
    return result


def export_workspace_cpa_session_from_browser(
    page,
    *,
    workspace_id: str = "",
    output_dir: str | Path | None = None,
    sub2api_output_dir: str | Path | None = None,
    export_cpa_json: bool = True,
    export_sub2api_json: bool = True,
    now: datetime | None = None,
    log=None,
) -> dict[str, Any]:
    workspace_id = str(workspace_id or "").strip()
    if workspace_id:
        switch_chatgpt_workspace_via_profile_menu(page, workspace_id=workspace_id, log=log)

    session_url = f"{CHATGPT_APP}/api/auth/session"
    page.goto(session_url, wait_until="domcontentloaded", timeout=60000)
    session_json = _read_json_body_from_page(page)
    cpa_json = convert_chatgpt_session_to_cpa_json(session_json, now=now)
    sub2api_json = convert_chatgpt_session_to_sub2api_json(session_json, workspace_id=workspace_id)
    cpa_path = None
    sub2api_path = None
    if export_cpa_json:
        cpa_path = save_cpa_json_locally(
            cpa_json,
            email=str(cpa_json.get("email") or ""),
            output_dir=output_dir,
            now=now,
        )
    if export_sub2api_json:
        sub2api_path = save_sub2api_json_locally(
            sub2api_json,
            email=str(cpa_json.get("email") or ""),
            output_dir=sub2api_output_dir if sub2api_output_dir is not None else output_dir,
            now=now,
        )
    if callable(log):
        try:
            if cpa_path:
                log(f"Workspace Join: CPA JSON saved to {cpa_path}")
            if sub2api_path:
                log(f"Workspace Join: Sub2Api JSON saved to {sub2api_path}")
        except Exception:
            pass
    return {
        "ok": True,
        "path": str(cpa_path or sub2api_path or ""),
        "cpa_path": str(cpa_path or ""),
        "sub2api_path": str(sub2api_path or ""),
        "workspace_id": workspace_id,
        "session_url": session_url,
        "email": cpa_json.get("email", ""),
        "account_id": cpa_json.get("account_id", ""),
        "expired": cpa_json.get("expired", ""),
        "access_token": cpa_json.get("access_token", ""),
        "refresh_token": cpa_json.get("refresh_token", ""),
        "id_token": cpa_json.get("id_token", ""),
        "session_token": cpa_json.get("session_token", ""),
    }
