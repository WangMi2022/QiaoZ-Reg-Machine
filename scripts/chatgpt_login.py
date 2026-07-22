#!/usr/bin/env python3
"""单文件 ChatGPT OAuth 登录与凭证导出工具。

仅依赖 ``playwright`` 和 ``curl_cffi``，不依赖 QiaoZ Reg Machine 的其他模块。
"""

from __future__ import annotations

import argparse
import base64
import concurrent.futures
import hashlib
import json
import os
import re
import secrets
import sys
import time
import urllib.parse
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Iterable, Sequence

from curl_cffi import requests as curl_requests
from playwright.sync_api import sync_playwright
import pyotp


OPENAI_AUTH = os.environ.get("OPENAI_AUTH_BASE_URL", "https://auth.openai.com")
CHATGPT_APP = os.environ.get("CHATGPT_APP_URL", "https://chatgpt.com")
OAUTH_CLIENT_ID = os.environ.get(
    "OAUTH_CLIENT_ID",
    "app_X8zY6vW2pQ9tR3dE7nK1jL5gH",
)
OAUTH_AUTH_URL = f"{OPENAI_AUTH}/api/accounts/authorize"
OAUTH_TOKEN_URL = f"{OPENAI_AUTH}/oauth/token"
OAUTH_REDIRECT_URI = f"{CHATGPT_APP}/api/auth/callback/openai"
OAUTH_SCOPE = (
    "openid email profile offline_access model.request model.read "
    "organization.read organization.write"
)
DEFAULT_OUTPUT = "chatgpt_login_result.json"
DEFAULT_BATCH_OUTPUT = "chatgpt_batch_plan.json"
DEFAULT_NEW_PASSWORD_ENV = "CHATGPT_NEW_PASSWORD"

_EMAIL_PATTERN = re.compile(r"^[^\s@|]+@[^\s@|]+\.[^\s@|]+$")

PROVIDER_ALIASES = {
    "gmail": "google",
    "outlook": "microsoft",
    "hotmail": "microsoft",
    "live": "microsoft",
    "windowslive": "microsoft",
    "twitter": "x",
}
PROVIDER_LABELS = {
    "google": "Google",
    "microsoft": "Microsoft",
    "apple": "Apple",
    "github": "GitHub",
    "x": "X",
}
PROVIDER_HINTS = {
    "google": ("google", "google-oauth2"),
    "microsoft": ("microsoft", "windowslive", "outlook", "live"),
    "apple": ("apple",),
    "github": ("github",),
    "x": ("twitter", " x "),
}


def _normalize_provider(value: str) -> str:
    normalized = str(value or "").strip().lower().replace("_", "-")
    return PROVIDER_ALIASES.get(normalized, normalized)


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _decode_jwt(token: str) -> dict:
    if not token or token.count(".") < 2:
        return {}
    segment = token.split(".")[1]
    padding = "=" * ((4 - len(segment) % 4) % 4)
    try:
        return json.loads(base64.urlsafe_b64decode(segment + padding).decode("utf-8"))
    except Exception:
        return {}


def _proxy_dict(proxy: str) -> dict | None:
    if not proxy:
        return None
    return {"http": proxy, "https": proxy}


def _playwright_proxy(proxy: str) -> dict | None:
    if not proxy:
        return None
    parsed = urllib.parse.urlparse(proxy)
    if not parsed.scheme or not parsed.hostname:
        return {"server": proxy}
    server = f"{parsed.scheme}://{parsed.hostname}"
    if parsed.port:
        server += f":{parsed.port}"
    config = {"server": server}
    if parsed.username:
        config["username"] = urllib.parse.unquote(parsed.username)
    if parsed.password:
        config["password"] = urllib.parse.unquote(parsed.password)
    return config


@dataclass(frozen=True)
class OAuthStart:
    auth_url: str
    state: str
    code_verifier: str


@dataclass(frozen=True)
class AccountRecord:
    """内存中的账号文件记录；敏感字段不会写入批量预检结果。"""

    line_number: int
    email: str
    current_password: str
    totp_secret: str


def _mask_email(email: str) -> str:
    local, separator, domain = email.partition("@")
    if not separator:
        return "***"
    visible = local[:2] if len(local) > 2 else local[:1]
    return f"{visible}***@{domain}"


def parse_account_line(raw_line: str, line_number: int) -> AccountRecord:
    """解析 ``邮箱|当前密码|TOTP_BASE32密钥``，错误信息不回显原始内容。"""
    parts = [part.strip() for part in raw_line.strip().split("|")]
    if len(parts) != 3:
        raise ValueError(f"第 {line_number} 行应包含 3 个以 | 分隔的字段")

    email, current_password, totp_secret = parts
    if not _EMAIL_PATTERN.fullmatch(email):
        raise ValueError(f"第 {line_number} 行邮箱格式错误")
    if not current_password:
        raise ValueError(f"第 {line_number} 行当前密码为空")

    normalized_secret = totp_secret.replace(" ", "").upper()
    if not normalized_secret:
        raise ValueError(f"第 {line_number} 行 TOTP 密钥为空")
    try:
        pyotp.TOTP(normalized_secret).now()
    except Exception as exc:
        raise ValueError(f"第 {line_number} 行 TOTP Base32 密钥格式错误") from exc

    return AccountRecord(
        line_number=line_number,
        email=email,
        current_password=current_password,
        totp_secret=normalized_secret,
    )


def load_account_records(path: str, concurrency: int) -> list[AccountRecord]:
    """并发校验账号文件并按原始行号返回记录。"""
    input_path = Path(path).expanduser().resolve()
    if not input_path.is_file():
        raise ValueError(f"账号文件不存在：{input_path}")

    candidates = [
        (line_number, raw_line)
        for line_number, raw_line in enumerate(
            input_path.read_text(encoding="utf-8-sig").splitlines(),
            start=1,
        )
        if raw_line.strip() and not raw_line.lstrip().startswith("#")
    ]
    if not candidates:
        raise ValueError("账号文件中没有可处理的记录")

    def parse(candidate: tuple[int, str]) -> AccountRecord:
        line_number, raw_line = candidate
        return parse_account_line(raw_line, line_number)

    errors: list[str] = []
    records: list[AccountRecord] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as executor:
        futures = [executor.submit(parse, candidate) for candidate in candidates]
        for future in futures:
            try:
                records.append(future.result())
            except ValueError as exc:
                errors.append(str(exc))

    if errors:
        raise ValueError("账号文件校验失败：" + "；".join(errors))

    records.sort(key=lambda item: item.line_number)
    seen: dict[str, int] = {}
    duplicates: list[str] = []
    for record in records:
        key = record.email.casefold()
        if key in seen:
            duplicates.append(
                f"第 {record.line_number} 行与第 {seen[key]} 行账号重复"
            )
        else:
            seen[key] = record.line_number
    if duplicates:
        raise ValueError("账号文件校验失败：" + "；".join(duplicates))
    return records


def build_batch_plan(args: argparse.Namespace) -> dict:
    """生成脱敏批量预检计划，不发起网络登录或输出任何密钥。"""
    new_password = str(os.environ.get(args.new_password_env) or "")
    if not new_password:
        raise ValueError(
            f"环境变量 {args.new_password_env} 中未配置统一新密码"
        )
    records = load_account_records(args.accounts_file, args.concurrency)
    return {
        "mode": "batch_preflight",
        "accounts_file": str(Path(args.accounts_file).expanduser().resolve()),
        "record_count": len(records),
        "concurrency": args.concurrency,
        "new_password_configured": True,
        "accounts": [
            {
                "line_number": record.line_number,
                "email": _mask_email(record.email),
                "status": "ready",
            }
            for record in records
        ],
        "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


def create_oauth_start() -> OAuthStart:
    state = secrets.token_urlsafe(16)
    verifier = secrets.token_urlsafe(64)
    challenge = _b64url(hashlib.sha256(verifier.encode("ascii")).digest())
    query = urllib.parse.urlencode({
        "client_id": OAUTH_CLIENT_ID,
        "response_type": "code",
        "redirect_uri": OAUTH_REDIRECT_URI,
        "scope": OAUTH_SCOPE,
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "prompt": "login",
        "screen_hint": "login_or_signup",
    })
    return OAuthStart(
        auth_url=f"{OAUTH_AUTH_URL}?{query}",
        state=state,
        code_verifier=verifier,
    )


def _parse_callback(url: str, expected_state: str) -> str:
    parsed = urllib.parse.urlparse(url)
    params = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
    error = str((params.get("error") or [""])[0])
    if error:
        description = str((params.get("error_description") or [""])[0])
        raise RuntimeError(f"OAuth 返回错误：{error} {description}".strip())
    code = str((params.get("code") or [""])[0]).strip()
    state = str((params.get("state") or [""])[0]).strip()
    if not code:
        raise RuntimeError("OAuth 回调缺少 code")
    if state != expected_state:
        raise RuntimeError("OAuth state 校验失败")
    return code


def exchange_code(code: str, start: OAuthStart, proxy: str, timeout: int) -> dict:
    response = curl_requests.post(
        OAUTH_TOKEN_URL,
        data={
            "grant_type": "authorization_code",
            "client_id": OAUTH_CLIENT_ID,
            "code": code,
            "redirect_uri": OAUTH_REDIRECT_URI,
            "code_verifier": start.code_verifier,
        },
        headers={
            "content-type": "application/x-www-form-urlencoded",
            "accept": "application/json",
        },
        proxies=_proxy_dict(proxy),
        timeout=min(max(timeout, 10), 60),
        impersonate="chrome",
    )
    if response.status_code != 200:
        raise RuntimeError(
            f"Token 交换失败：HTTP {response.status_code} {response.text[:300]}"
        )
    payload = response.json()
    if not payload.get("access_token"):
        raise RuntimeError("Token 交换结果缺少 access_token")
    return payload


class LoginBrowser:
    def __init__(
        self,
        *,
        proxy: str = "",
        headless: bool = False,
        chrome_user_data_dir: str = "",
        chrome_cdp_url: str = "",
        log: Callable[[str], None] = print,
    ):
        self.proxy = proxy
        self.headless = headless
        self.chrome_user_data_dir = chrome_user_data_dir
        self.chrome_cdp_url = chrome_cdp_url
        self.log = log
        self._pw = None
        self.browser = None
        self.context = None
        self.page = None
        self._persistent = False
        self._owns_browser = False
        self._callback_urls: list[str] = []
        self._last_totp_step = -1

    def __enter__(self):
        self._pw = sync_playwright().start()
        proxy_config = _playwright_proxy(self.proxy)
        if self.chrome_cdp_url:
            self.browser = self._pw.chromium.connect_over_cdp(self.chrome_cdp_url)
            self.context = (
                self.browser.contexts[0]
                if self.browser.contexts
                else self.browser.new_context()
            )
        elif self.chrome_user_data_dir:
            kwargs = {"channel": "chrome", "headless": False}
            if proxy_config:
                kwargs["proxy"] = proxy_config
            self.context = self._pw.chromium.launch_persistent_context(
                str(Path(self.chrome_user_data_dir).expanduser()),
                **kwargs,
            )
            self._persistent = True
        else:
            kwargs = {"headless": self.headless}
            if proxy_config:
                kwargs["proxy"] = proxy_config
            self.browser = self._pw.chromium.launch(**kwargs)
            self._owns_browser = True
            self.context = self.browser.new_context()

        pages = self.context.pages
        self.page = pages[0] if pages else self.context.new_page()
        for page in self.context.pages:
            self._watch_page(page)
        self.context.on("page", self._watch_page)
        return self

    def __exit__(self, exc_type, exc, tb):
        try:
            if self._persistent and self.context:
                self.context.close()
            elif self._owns_browser and self.browser:
                self.browser.close()
        finally:
            if self._pw:
                self._pw.stop()

    def _watch_page(self, page) -> None:
        def capture_url(value) -> None:
            url = str(getattr(value, "url", value) or "")
            if url.startswith(OAUTH_REDIRECT_URI) and (
                "code=" in url or "error=" in url
            ):
                self._callback_urls.append(url)

        page.on("request", capture_url)
        page.on("framenavigated", capture_url)

    def pages(self) -> list:
        pages = [page for page in self.context.pages if not page.is_closed()]
        return pages or ([self.page] if self.page else [])

    def active_page(self):
        return self.pages()[-1]

    def goto(self, url: str) -> None:
        last_error = None
        for attempt in range(1, 4):
            try:
                self.active_page().goto(url, wait_until="domcontentloaded", timeout=45_000)
                return
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                if attempt < 3:
                    self.log(f"打开登录页失败，第 {attempt}/3 次重试：{str(exc)[:120]}")
                    time.sleep(attempt * 1.5)
        raise RuntimeError(f"登录页打开失败：{last_error}")

    def click_provider(self, provider: str) -> bool:
        provider = _normalize_provider(provider)
        if not provider:
            return False
        label = PROVIDER_LABELS.get(provider, provider)
        hints = list(PROVIDER_HINTS.get(provider, (provider,)))
        try:
            return bool(self.active_page().evaluate(
                """
                ({ hints, label }) => {
                  const nodes = Array.from(document.querySelectorAll(
                    'button, a, [role="button"], input[type="submit"], input[type="button"]'
                  ));
                  let best = null;
                  for (const node of nodes) {
                    if (!node || node.disabled) continue;
                    const text = [
                      node.innerText || '', node.textContent || '', node.value || '',
                      node.getAttribute('aria-label') || '', node.getAttribute('href') || '',
                      node.getAttribute('data-provider') || '', node.getAttribute('title') || ''
                    ].join(' ').toLowerCase();
                    let score = text.includes(label.toLowerCase()) ? 3 : 0;
                    for (const hint of hints) {
                      if (hint && text.includes(hint.toLowerCase())) score += 2;
                    }
                    if (score > 0 && (!best || score > best.score)) best = { node, score };
                  }
                  if (!best) return false;
                  best.node.click();
                  return true;
                }
                """,
                {"hints": hints, "label": label},
            ))
        except Exception:
            return False

    def try_fill_totp(self, secret: str) -> bool:
        """在 OpenAI 登录页检测验证码输入框并填入本地生成的 TOTP。"""
        if not secret:
            return False
        step = int(time.time() // 30)
        if step == self._last_totp_step:
            return False
        try:
            code = pyotp.TOTP(secret.replace(" ", "").strip()).now()
        except Exception as exc:
            raise RuntimeError(f"本地 2FA 密钥格式错误：{exc}") from exc

        selectors = (
            'input[autocomplete="one-time-code"]',
            'input[name*="otp" i]',
            'input[id*="otp" i]',
            'input[name*="code" i][inputmode="numeric"]',
            'input[inputmode="numeric"][maxlength="6"]',
        )
        for page in self.pages():
            if "openai.com" not in str(page.url or ""):
                continue
            for selector in selectors:
                locator = page.locator(selector)
                for index in range(locator.count()):
                    field = locator.nth(index)
                    try:
                        if not field.is_visible():
                            continue
                        field.fill(code)
                        field.press("Enter")
                        self._last_totp_step = step
                        self.log("已使用 pyotp 在本地生成并填入 2FA 临时码")
                        return True
                    except Exception:
                        continue

            digit_fields = page.locator(
                'input[inputmode="numeric"][maxlength="1"]:visible'
            )
            if digit_fields.count() >= len(code):
                try:
                    for index, digit in enumerate(code):
                        digit_fields.nth(index).fill(digit)
                    digit_fields.nth(len(code) - 1).press("Enter")
                    self._last_totp_step = step
                    self.log("已使用 pyotp 在本地生成并填入 2FA 临时码")
                    return True
                except Exception:
                    pass
        return False

    def wait_for_callback(self, timeout: int, *, totp_secret: str = "") -> str:
        deadline = time.time() + timeout
        while time.time() < deadline:
            self.try_fill_totp(totp_secret)
            if self._callback_urls:
                return self._callback_urls[-1]
            for page in self.pages():
                url = str(page.url or "")
                if url.startswith(OAUTH_REDIRECT_URI) and (
                    "code=" in url or "error=" in url
                ):
                    return url
            time.sleep(0.25)
        return ""

    def wait_for_session(self, timeout: int) -> dict:
        """使用浏览器上下文 Cookie 轮询 ChatGPT NextAuth session。"""
        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                response = self.context.request.get(
                    f"{CHATGPT_APP}/api/auth/session",
                    headers={
                        "accept": "application/json",
                        "referer": f"{CHATGPT_APP}/",
                    },
                    timeout=min(10_000, max(1_000, int((deadline - time.time()) * 1000))),
                    fail_on_status_code=False,
                )
                if response.status == 200:
                    payload = response.json()
                    if isinstance(payload, dict) and (
                        payload.get("accessToken")
                        or payload.get("access_token")
                        or payload.get("user")
                    ):
                        return payload
            except Exception:
                pass
            time.sleep(0.5)
        return {}

    def cookies(self, domains: Iterable[str] = ("chatgpt.com", "openai.com")) -> list[dict]:
        filters = tuple(domains)
        return [
            cookie
            for cookie in self.context.cookies()
            if any(part in str(cookie.get("domain") or "") for part in filters)
        ]


def _cookie_header(cookies: list[dict]) -> str:
    return "; ".join(
        f"{cookie.get('name')}={cookie.get('value')}"
        for cookie in cookies
        if cookie.get("name")
    )


def _cookie_value(cookies: list[dict], name: str) -> str:
    for cookie in cookies:
        if cookie.get("name") == name:
            return str(cookie.get("value") or "")
    return ""


def _fetch_profile(access_token: str, proxy: str) -> dict:
    try:
        response = curl_requests.get(
            f"{CHATGPT_APP}/backend-api/me",
            headers={
                "authorization": f"Bearer {access_token}",
                "accept": "application/json",
            },
            proxies=_proxy_dict(proxy),
            timeout=20,
            impersonate="chrome",
        )
        return response.json() if response.status_code == 200 else {}
    except Exception:
        return {}


def _session_access_token(session: dict) -> str:
    return str(session.get("accessToken") or session.get("access_token") or "").strip()


def _normalise_session(session: dict, cookies: list[dict], access_token: str) -> dict:
    result = dict(session or {})
    session_token = (
        str(result.get("sessionToken") or result.get("session_token") or "").strip()
        or _cookie_value(cookies, "__Secure-next-auth.session-token")
    )
    if access_token:
        result.setdefault("accessToken", access_token)
        result.setdefault("access_token", access_token)
    if session_token:
        result.setdefault("sessionToken", session_token)
        result.setdefault("session_token", session_token)
    result["cookies"] = _cookie_header(cookies)
    return result


def _build_result(
    *,
    args: argparse.Namespace,
    token_info: dict,
    session_info: dict,
    cookies: list[dict],
) -> dict:
    session_access_token = _session_access_token(session_info)
    access_token = session_access_token or str(token_info.get("access_token") or "").strip()
    id_token = str(token_info.get("id_token") or "")
    claims = _decode_jwt(id_token) or _decode_jwt(access_token)
    auth_claims = claims.get("https://api.openai.com/auth") or {}
    profile = _fetch_profile(access_token, args.proxy) if access_token else {}
    session_user = session_info.get("user") if isinstance(session_info.get("user"), dict) else {}
    actual_email = str(
        session_user.get("email")
        or session_info.get("email")
        or claims.get("email")
        or profile.get("email")
        or ""
    ).strip()
    if args.email and actual_email and actual_email.lower() != args.email.lower():
        raise RuntimeError(f"登录邮箱不一致：实际 {actual_email}，预期 {args.email}")

    session = _normalise_session(session_info, cookies, access_token)
    session_token = str(session.get("sessionToken") or "")
    expires_at = str(
        session.get("expires")
        or session.get("expiresAt")
        or session.get("expires_at")
        or ""
    )
    return {
        "email": actual_email or args.email,
        "account_id": str(auth_claims.get("chatgpt_account_id") or ""),
        "access_token": access_token,
        "refresh_token": str(token_info.get("refresh_token") or ""),
        "id_token": id_token,
        "expires_in": token_info.get("expires_in"),
        "expires_at": expires_at,
        "token_type": token_info.get("token_type"),
        "session_extracted": bool(session_access_token or session_token),
        "session_source": "chatgpt_session" if session_access_token else "oauth_token_exchange",
        "session_token": session_token,
        "session": session,
        "cookies": _cookie_header(cookies),
        "cookie_items": cookies,
        "profile": profile,
    }


def _complete_login_round(
    browser: LoginBrowser,
    args: argparse.Namespace,
    *,
    totp_secret: str,
    log: Callable[[str], None],
) -> tuple[dict, dict, list[dict]]:
    start = create_oauth_start()
    browser._callback_urls.clear()
    browser.goto(start.auth_url)
    time.sleep(1)
    if args.provider:
        clicked = browser.click_provider(args.provider)
        log(f"登录方式 {args.provider}：{'已点击' if clicked else '等待手动选择'}")
    log("请在浏览器中使用账号和密码登录；密码只在浏览器页面中输入")
    log(f"登录最长等待 {args.timeout} 秒")

    callback_url = browser.wait_for_callback(
        args.timeout,
        totp_secret=totp_secret,
    )
    if not callback_url:
        raise RuntimeError(f"{args.timeout} 秒内未捕获 OAuth 回调")
    code = _parse_callback(callback_url, start.state)

    log(f"OAuth 回调已完成，正在提取 ChatGPT session（最长 {args.session_timeout} 秒）")
    session_info = browser.wait_for_session(args.session_timeout)
    token_info = {}
    if _session_access_token(session_info):
        log("ChatGPT session 提取成功")
    else:
        log("ChatGPT session 暂未返回 accessToken，回退到 OAuth Token 交换")
        token_info = exchange_code(code, start, args.proxy, args.timeout)
        session_info = browser.wait_for_session(min(args.session_timeout, 5))
    cookies = browser.cookies()
    return token_info, session_info, cookies


def perform_login(args: argparse.Namespace) -> dict:
    log = (lambda _message: None) if args.quiet else (
        lambda message: print(message, file=sys.stderr, flush=True)
    )
    totp_secret = ""
    if args.totp_secret_env:
        totp_secret = str(os.environ.get(args.totp_secret_env) or "").strip()
        if not totp_secret:
            raise RuntimeError(f"环境变量 {args.totp_secret_env} 中未找到 2FA 密钥")

    with LoginBrowser(
        proxy=args.proxy,
        headless=args.headless,
        chrome_user_data_dir=args.chrome_user_data_dir,
        chrome_cdp_url=args.chrome_cdp_url,
        log=log,
    ) as browser:
        token_info, session_info, cookies = _complete_login_round(
            browser,
            args,
            totp_secret=totp_secret,
            log=log,
        )

        if args.guided_password_change:
            browser.active_page().goto(
                args.password_settings_url,
                wait_until="domcontentloaded",
                timeout=45_000,
            )
            print(
                "请在浏览器官方设置页面中手动修改密码。完成后回到终端按 Enter。",
                file=sys.stderr,
                flush=True,
            )
            input()
            browser.context.clear_cookies()
            log("现有登录态已清除，请使用新密码重新登录")
            token_info, session_info, cookies = _complete_login_round(
                browser,
                args,
                totp_secret=totp_secret,
                log=log,
            )

    result = _build_result(
        args=args,
        token_info=token_info,
        session_info=session_info,
        cookies=cookies,
    )
    if args.require_session and not result["session_extracted"]:
        raise RuntimeError("登录完成，但未提取到 ChatGPT session")
    return result


def _verification_result(result: dict) -> dict:
    """返回不含 Token、Cookie 和密码的 Session 验证摘要。"""
    return {
        "session_valid": bool(result.get("session_extracted")),
        "session_extracted": bool(result.get("session_extracted")),
        "session_source": str(result.get("session_source") or ""),
        "email": str(result.get("email") or ""),
        "account_id": str(result.get("account_id") or ""),
        "expires_at": str(result.get("expires_at") or ""),
        "verified_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


def write_result(result: dict, output: str) -> Path | None:
    payload = json.dumps(result, ensure_ascii=False, indent=2)
    if output == "-":
        print(payload)
        return None
    path = Path(output).expanduser().resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(payload + "\n", encoding="utf-8")
    if os.name != "nt":
        path.chmod(0o600)
    return path


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="独立 ChatGPT OAuth 登录与凭证导出工具。",
    )
    parser.add_argument("--email", default="", help="预期登录邮箱。")
    parser.add_argument(
        "--accounts-file",
        default="",
        help="批量预检账号文件，每行格式为 邮箱|当前密码|TOTP_BASE32密钥。",
    )
    parser.add_argument(
        "--concurrency",
        type=int,
        default=1,
        help="批量本地校验并发数，默认 1，最大 32。",
    )
    parser.add_argument(
        "--new-password-env",
        default=DEFAULT_NEW_PASSWORD_ENV,
        help=(
            "保存统一新密码的环境变量名，默认 CHATGPT_NEW_PASSWORD；"
            "值不会出现在命令行、日志或预检结果中。"
        ),
    )
    parser.add_argument(
        "--provider",
        default="",
        help="优先登录方式：google、microsoft、apple、github 或 x。",
    )
    parser.add_argument("--proxy", default="", help="HTTP/HTTPS/SOCKS5 代理。")
    parser.add_argument("--timeout", type=int, default=300, help="登录超时秒数。")
    parser.add_argument(
        "--session-timeout",
        type=int,
        default=30,
        help="登录后等待 ChatGPT session 的秒数，默认 30。",
    )
    parser.add_argument(
        "--require-session",
        action="store_true",
        help="未提取到 session 时返回失败。",
    )
    parser.add_argument(
        "--totp-secret-env",
        default="",
        help="保存 TOTP 密钥的环境变量名；临时码由 pyotp 在本地生成。",
    )
    parser.add_argument(
        "--guided-password-change",
        action="store_true",
        help="首次登录后打开官方安全设置，手动改密后清除登录态并重新登录。",
    )
    parser.add_argument(
        "--password-settings-url",
        default=f"{CHATGPT_APP}/#settings/Security",
        help="官方密码安全设置页面地址。",
    )
    parser.add_argument(
        "--verify-session-only",
        action="store_true",
        help="只保存 Session 有效性、邮箱和过期时间，不保存 Token/Cookie。",
    )
    parser.add_argument("--headless", action="store_true", help="无头浏览器模式。")
    parser.add_argument("--chrome-user-data-dir", default="", help="Chrome 用户目录。")
    parser.add_argument("--chrome-cdp-url", default="", help="Chrome CDP 地址。")
    parser.add_argument(
        "--output",
        default=DEFAULT_OUTPUT,
        help="结果文件；使用 - 输出到标准输出。",
    )
    parser.add_argument("--quiet", action="store_true", help="隐藏过程日志。")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.timeout <= 0 or args.session_timeout <= 0:
        print("错误：--timeout 和 --session-timeout 必须大于 0", file=sys.stderr)
        return 2
    if args.concurrency <= 0 or args.concurrency > 32:
        print("错误：--concurrency 必须在 1 到 32 之间", file=sys.stderr)
        return 2
    try:
        if args.accounts_file:
            result = build_batch_plan(args)
            output = (
                DEFAULT_BATCH_OUTPUT
                if args.output == DEFAULT_OUTPUT
                else args.output
            )
            path = write_result(result, output)
        else:
            result = perform_login(args)
            if args.totp_secret_env or args.guided_password_change or args.verify_session_only:
                result = _verification_result(result)
            path = write_result(result, args.output)
    except KeyboardInterrupt:
        print("登录已取消", file=sys.stderr)
        return 130
    except Exception as exc:  # noqa: BLE001
        print(f"登录失败：{exc}", file=sys.stderr)
        return 1
    if path:
        if args.accounts_file:
            print(
                f"批量预检完成：{result.get('record_count', 0)} 条记录",
                file=sys.stderr,
            )
        else:
            print(f"登录成功：{result.get('email') or '-'}", file=sys.stderr)
        print(f"结果已保存：{path}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
