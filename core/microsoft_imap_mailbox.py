"""Microsoft Outlook/Hotmail 快速收件工具。

参考 k12-reg-master 的 Hotmail provider：

1. 使用四列账号里的 ``client_id + refresh_token`` 换取 Microsoft access token；
2. 用 IMAP XOAUTH2 登录 outlook.office365.com；
3. 先扫 INBOX/Junk 最近邮件，未命中则进入 IMAP IDLE；
4. 收到 EXISTS/RECENT 推送后立即拉取最新邮件并提取 6 位验证码。

这样可以绕过固定 sleep 轮询，OpenAI 验证邮件一到达就能被取到。
"""

from __future__ import annotations

import email as email_lib
import html
import imaplib
import queue
import re
import socket
import ssl
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from email.header import decode_header
from email.utils import getaddresses, parsedate_to_datetime
from typing import Any

import requests


MICROSOFT_CONSUMERS_TOKEN_URL = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token"
MICROSOFT_COMMON_TOKEN_URL = "https://login.microsoftonline.com/common/oauth2/v2.0/token"
OUTLOOK_IMAP_HOST = "outlook.office365.com"
OUTLOOK_IMAP_PORT = 993
DEFAULT_MESSAGE_FETCH_LIMIT = 10
DEFAULT_IDLE_SLICE_SECONDS = 15
DEFAULT_TOKEN_TIMEOUT_SECONDS = 25
DEFAULT_IMAP_TIMEOUT_SECONDS = 20
DEFAULT_IMAP_SCOPES = (
    "",
    "https://outlook.office.com/IMAP.AccessAsUser.All offline_access",
    "https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send offline_access",
    "openid profile User.Read Mail.ReadWrite Mail.Send Mail.Read",
)


_ACCESS_TOKEN_CACHE: dict[tuple[str, str], tuple[str, float]] = {}
_CACHE_LOCK = threading.Lock()


@dataclass(slots=True)
class MicrosoftMailMessage:
    id: str
    folder: str
    subject: str
    sender: str
    recipients: list[str]
    body: str
    received_at: float


def _normalise_email(value: str) -> str:
    value = str(value or "").strip().lower()
    match = re.search(r"<([^>]+)>", value)
    return (match.group(1) if match else value).strip()


def _decode_mime(value: str) -> str:
    parts: list[str] = []
    for raw, charset in decode_header(value or ""):
        if isinstance(raw, bytes):
            parts.append(raw.decode(charset or "utf-8", errors="replace"))
        else:
            parts.append(str(raw or ""))
    return "".join(parts)


def _message_datetime(value: str) -> float:
    try:
        parsed = parsedate_to_datetime(str(value or ""))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.timestamp()
    except Exception:
        return 0.0


def _body_parts(message) -> list[str]:
    parts: list[str] = []
    if message.is_multipart():
        for part in message.walk():
            if part.get_content_type() not in {"text/plain", "text/html"}:
                continue
            payload = part.get_payload(decode=True)
            if not payload:
                continue
            charset = part.get_content_charset() or "utf-8"
            parts.append(payload.decode(charset, errors="replace"))
    else:
        payload = message.get_payload(decode=True)
        if payload:
            charset = message.get_content_charset() or "utf-8"
            parts.append(payload.decode(charset, errors="replace"))
    return parts


def _clean_text(value: str) -> str:
    text = html.unescape(str(value or ""))
    text = re.sub(r"<script\b[^>]*>[\s\S]*?</script>", " ", text, flags=re.I)
    text = re.sub(r"<style\b[^>]*>[\s\S]*?</style>", " ", text, flags=re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[A-Za-z]{2,}", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def _normalise_six_digits(value: str | None) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    return digits if len(digits) == 6 else ""


def extract_verification_code(text: str, code_pattern: str | None = None) -> str:
    raw = _clean_text(text)
    if not raw:
        return ""

    if code_pattern:
        match = re.search(code_pattern, raw)
        if match:
            return match.group(1) if match.groups() else match.group(0)

    patterns = (
        r"\b((?:\d[\s-]*){6})\b(?=.{0,80}\b(?:is your|your|OpenAI|ChatGPT|verification|security|login|sign[-\s]?in|code|验证码)\b)",
        r"\b(?:OpenAI|ChatGPT|verification|security|login|sign[-\s]?in|code|验证码)\b.{0,120}?\b((?:\d[\s-]*){6})\b",
        r"\b((?:\d[\s-]*){6})\b.{0,80}?\b(?:OpenAI|ChatGPT|verification|security|login|sign[-\s]?in|code|验证码)\b",
        r"\b(\d{6})\b",
    )
    for pattern in patterns:
        match = re.search(pattern, raw, flags=re.I)
        code = _normalise_six_digits(match.group(1) if match and match.groups() else (match.group(0) if match else ""))
        if code:
            return code
    return ""


def _parse_fetch_item(item: Any, folder: str) -> MicrosoftMailMessage | None:
    if not isinstance(item, tuple) or len(item) < 2:
        return None
    meta = item[0] if isinstance(item[0], bytes) else str(item[0]).encode()
    raw = item[1]
    if not isinstance(raw, bytes):
        return None
    uid_match = re.search(rb"\bUID\s+(\d+)", meta, flags=re.I)
    uid = uid_match.group(1).decode("ascii", errors="ignore") if uid_match else ""
    message = email_lib.message_from_bytes(raw)
    subject = _decode_mime(str(message.get("Subject", "") or ""))
    sender = _normalise_email(str(message.get("From", "") or ""))
    recipient_headers = [
        str(message.get(name, "") or "")
        for name in ("To", "Cc", "Delivered-To", "X-Original-To", "Envelope-To")
    ]
    recipients = [
        _normalise_email(addr)
        for _name, addr in getaddresses(recipient_headers)
        if _normalise_email(addr)
    ]
    body = "\n".join(_body_parts(message))
    received_at = _message_datetime(str(message.get("Date", "") or ""))
    message_id = str(message.get("Message-ID") or uid or f"{folder}:{subject}:{received_at}")
    return MicrosoftMailMessage(
        id=f"ms-imap:{folder}:{message_id}",
        folder=folder,
        subject=subject,
        sender=sender,
        recipients=recipients,
        body=body,
        received_at=received_at,
    )


def _refresh_access_token(
    *,
    email: str,
    client_id: str,
    refresh_token: str,
    proxies: dict | None = None,
    timeout: int = DEFAULT_TOKEN_TIMEOUT_SECONDS,
) -> str:
    cache_key = (client_id, refresh_token[:48])
    now = time.time()
    with _CACHE_LOCK:
        cached = _ACCESS_TOKEN_CACHE.get(cache_key)
        if cached and cached[1] > now + 60:
            return cached[0]

    errors: list[str] = []
    endpoints = (MICROSOFT_CONSUMERS_TOKEN_URL, MICROSOFT_COMMON_TOKEN_URL)
    for endpoint in endpoints:
        for scope in DEFAULT_IMAP_SCOPES:
            data = {
                "client_id": client_id,
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            }
            if scope:
                data["scope"] = scope
            try:
                response = requests.post(endpoint, data=data, proxies=proxies, timeout=timeout)
            except Exception as exc:
                errors.append(f"{endpoint}: request failed: {str(exc)[:160]}")
                continue
            if response.status_code != 200:
                errors.append(f"{endpoint}: HTTP {response.status_code} {response.text[:160]}")
                continue
            payload = response.json() or {}
            token = str(payload.get("access_token") or "").strip()
            if not token:
                errors.append(f"{endpoint}: missing access_token")
                continue
            expires_in = int(payload.get("expires_in") or 3300)
            with _CACHE_LOCK:
                _ACCESS_TOKEN_CACHE[cache_key] = (token, now + max(expires_in - 120, 300))
            return token

    detail = " | ".join(errors[-4:]) if errors else "no token strategies attempted"
    raise RuntimeError(f"Microsoft IMAP access_token 刷新失败({email}): {detail}")


def _connect_xoauth2(email: str, access_token: str, timeout: int = DEFAULT_IMAP_TIMEOUT_SECONDS):
    conn = imaplib.IMAP4_SSL(
        OUTLOOK_IMAP_HOST,
        OUTLOOK_IMAP_PORT,
        timeout=timeout,
        ssl_context=ssl.create_default_context(),
    )
    auth = f"user={email}\x01auth=Bearer {access_token}\x01\x01".encode("utf-8")
    conn.authenticate("XOAUTH2", lambda _challenge: auth)
    return conn


def _select_folder(conn, folder: str) -> str:
    candidates = [folder]
    lower = folder.lower()
    if lower in {"junk", "junkemail", "junk email"}:
        candidates = ["Junk", "Junk Email", "junk", "junkemail"]
    if lower == "inbox":
        candidates = ["INBOX", "Inbox", "inbox"]
    last_error: Exception | None = None
    for candidate in candidates:
        try:
            typ, _data = conn.select(f'"{candidate}"' if " " in candidate else candidate, readonly=True)
            if typ == "OK":
                return candidate
        except Exception as exc:
            last_error = exc
            continue
    if last_error:
        raise last_error
    raise RuntimeError(f"无法选择 IMAP 文件夹: {folder}")


def _fetch_recent_messages(conn, folder: str, limit: int = DEFAULT_MESSAGE_FETCH_LIMIT) -> list[MicrosoftMailMessage]:
    selected = _select_folder(conn, folder)
    typ, data = conn.search(None, "ALL")
    if typ != "OK":
        return []
    ids = data[0].split() if data and data[0] else []
    if not ids:
        return []
    selected_ids = ids[-max(int(limit or DEFAULT_MESSAGE_FETCH_LIMIT), 1):]
    messages: list[MicrosoftMailMessage] = []
    for mid in selected_ids:
        try:
            typ, fetched = conn.fetch(mid, "(UID RFC822)")
        except Exception:
            continue
        if typ != "OK":
            continue
        for item in fetched or []:
            parsed = _parse_fetch_item(item, selected)
            if parsed:
                messages.append(parsed)
    messages.sort(key=lambda item: item.received_at, reverse=True)
    return messages


def _matches_target(message: MicrosoftMailMessage, target_email: str) -> bool:
    target = _normalise_email(target_email)
    if not target or not message.recipients:
        return True
    return target in {_normalise_email(item) for item in message.recipients}


def _match_code(
    messages: list[MicrosoftMailMessage],
    *,
    target_email: str,
    before_ids: set | None = None,
    keyword: str = "",
    code_pattern: str | None = None,
    otp_sent_at: float | None = None,
) -> str:
    seen = set(before_ids or [])
    min_received_at = 0.0
    if otp_sent_at is not None:
        try:
            # ``otp_sent_at`` is captured immediately before we call
            # email-otp/send.  A 2 minute grace window made browser/protocol
            # resend paths accept the previous OTP email as "new", which
            # repeatedly submitted stale codes and produced
            # wrong_email_otp_code.  Keep only a small clock-skew allowance.
            min_received_at = float(otp_sent_at) - 5
        except Exception:
            min_received_at = 0.0

    for message in sorted(messages, key=lambda item: item.received_at, reverse=True):
        seen_before = bool(message.id and message.id in seen)
        if min_received_at and message.received_at and message.received_at < min_received_at:
            continue
        if seen_before and not min_received_at:
            continue
        if not _matches_target(message, target_email):
            continue
        haystack = _clean_text(f"{message.subject}\n{message.sender}\n{message.body}")
        if keyword and keyword.lower() not in haystack.lower():
            continue
        code = extract_verification_code(haystack, code_pattern)
        if code:
            return code
    return ""


def _idle_wait(conn, seconds: float) -> bool:
    if seconds <= 0:
        return False
    imaplib.Commands.setdefault("IDLE", ("SELECTED",))
    tag = conn._command("IDLE")  # noqa: SLF001 - imaplib 无 public IDLE API
    try:
        line = conn._get_line()  # noqa: SLF001
        if not line.startswith(b"+"):
            return False
        old_timeout = conn.sock.gettimeout()
        conn.sock.settimeout(max(float(seconds), 0.1))
        try:
            while True:
                try:
                    event = conn._get_line()  # noqa: SLF001
                except (socket.timeout, TimeoutError):
                    return False
                if b"EXISTS" in event.upper() or b"RECENT" in event.upper():
                    return True
        finally:
            conn.sock.settimeout(old_timeout)
    finally:
        try:
            conn.send(b"DONE\r\n")
        except Exception:
            pass
        try:
            conn._command_complete("IDLE", tag)  # noqa: SLF001
        except Exception:
            pass


def fetch_recent_microsoft_messages(
    *,
    email: str,
    client_id: str,
    refresh_token: str,
    folders: tuple[str, ...] = ("INBOX", "Junk"),
    proxies: dict | None = None,
    limit: int = DEFAULT_MESSAGE_FETCH_LIMIT,
) -> list[MicrosoftMailMessage]:
    token = _refresh_access_token(
        email=email,
        client_id=client_id,
        refresh_token=refresh_token,
        proxies=proxies,
    )
    conn = _connect_xoauth2(email, token)
    try:
        messages: list[MicrosoftMailMessage] = []
        for folder in folders:
            try:
                messages.extend(_fetch_recent_messages(conn, folder, limit=limit))
            except Exception:
                continue
        messages.sort(key=lambda item: item.received_at, reverse=True)
        return messages
    finally:
        try:
            conn.logout()
        except Exception:
            pass


def get_microsoft_current_ids(
    *,
    email: str,
    client_id: str,
    refresh_token: str,
    proxies: dict | None = None,
) -> set[str]:
    return {
        message.id
        for message in fetch_recent_microsoft_messages(
            email=email,
            client_id=client_id,
            refresh_token=refresh_token,
            proxies=proxies,
        )
        if message.id
    }


def wait_for_microsoft_verification_code(
    *,
    email: str,
    client_id: str,
    refresh_token: str,
    timeout: int = 120,
    before_ids: set | None = None,
    keyword: str = "",
    code_pattern: str | None = None,
    otp_sent_at: float | None = None,
    proxies: dict | None = None,
    folders: tuple[str, ...] = ("INBOX", "Junk"),
) -> str | None:
    if not (email and client_id and refresh_token):
        return None

    token = _refresh_access_token(
        email=email,
        client_id=client_id,
        refresh_token=refresh_token,
        proxies=proxies,
    )
    deadline = time.monotonic() + max(int(timeout or 0), 1)
    seen = set(before_ids or [])

    # 先扫一次已有邮件；OpenAI 有时发送接口返回后邮件已经到了。
    initial = fetch_recent_microsoft_messages(
        email=email,
        client_id=client_id,
        refresh_token=refresh_token,
        folders=folders,
        proxies=proxies,
    )
    code = _match_code(
        initial,
        target_email=email,
        before_ids=seen,
        keyword=keyword,
        code_pattern=code_pattern,
        otp_sent_at=otp_sent_at,
    )
    if code:
        return code
    seen.update(message.id for message in initial if message.id)

    result_queue: "queue.Queue[str | None]" = queue.Queue()
    stop = threading.Event()

    def worker(folder: str) -> None:
        conn = None
        try:
            conn = _connect_xoauth2(email, token)
            _select_folder(conn, folder)
            while not stop.is_set() and time.monotonic() < deadline:
                remaining = deadline - time.monotonic()
                _idle_wait(conn, min(DEFAULT_IDLE_SLICE_SECONDS, remaining))
                if stop.is_set() or time.monotonic() >= deadline:
                    break
                messages = _fetch_recent_messages(conn, folder, limit=DEFAULT_MESSAGE_FETCH_LIMIT)
                found = _match_code(
                    messages,
                    target_email=email,
                    before_ids=seen,
                    keyword=keyword,
                    code_pattern=code_pattern,
                    otp_sent_at=otp_sent_at,
                )
                seen.update(message.id for message in messages if message.id)
                if found:
                    stop.set()
                    result_queue.put(found)
                    return
        except Exception:
            return
        finally:
            try:
                if conn is not None:
                    conn.logout()
            except Exception:
                pass

    threads = [
        threading.Thread(target=worker, args=(folder,), daemon=True, name=f"ms-imap-idle-{folder}")
        for folder in folders
    ]
    for thread in threads:
        thread.start()

    while time.monotonic() < deadline:
        try:
            result = result_queue.get(timeout=min(1.0, max(deadline - time.monotonic(), 0.1)))
        except queue.Empty:
            if all(not thread.is_alive() for thread in threads):
                break
            continue
        if result:
            stop.set()
            return result

    stop.set()
    return None
