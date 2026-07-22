"""98faka Outlook 邮箱接码 provider。

对接 https://app.98faka.top/ 的公开取件接口：
- POST /api/emails
- POST /api/email-body

邮箱池格式与 Hotmail/Outlook 四列一致：
    email----password----client_id----refresh_token
"""

from __future__ import annotations

import hashlib
import json
import re
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

import requests

from core.base_mailbox import BaseMailbox, MailboxAccount, _extract_verification_link
from core.local_ms_mailbox import parse_local_ms_pool_rows
from core.microsoft_imap_mailbox import get_microsoft_current_ids, wait_for_microsoft_verification_code


DEFAULT_98FAKA_API_URL = "https://app.98faka.top"
DEFAULT_STATE_FILE = Path(__file__).resolve().parent.parent / "data" / ".faka98_mailbox_pool_state.json"


@dataclass(frozen=True)
class Faka98MailboxEntry:
    email: str
    password: str = ""
    client_id: str = ""
    refresh_token: str = ""
    raw: str = ""

    @property
    def key(self) -> str:
        return self.email.strip().lower()

    @property
    def account_id(self) -> str:
        material = f"98faka:{self.key}:{self.refresh_token[:24]}"
        return hashlib.sha256(material.encode("utf-8")).hexdigest()[:24]

    def credentials(self) -> dict[str, str]:
        payload = {
            "email": self.email,
            "password": self.password,
            "client_id": self.client_id,
            "refresh_token": self.refresh_token,
        }
        return {key: value for key, value in payload.items() if value}


def _text(value: Any) -> str:
    return str(value or "").strip().strip("\ufeff")


def _truthy(value: Any) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "on", "y", "是"}


def _int(value: Any, default: int) -> int:
    try:
        return int(value)
    except Exception:
        return default


def parse_faka98_pool_rows(text: str) -> list[Faka98MailboxEntry]:
    entries: list[Faka98MailboxEntry] = []
    seen: set[str] = set()
    for row in parse_local_ms_pool_rows(text):
        if not row.email or not row.client_id or not row.refresh_token:
            continue
        entry = Faka98MailboxEntry(
            email=row.email,
            password=row.password,
            client_id=row.client_id,
            refresh_token=row.refresh_token,
            raw=row.raw,
        )
        dedupe_key = f"{entry.key}:{entry.refresh_token[:24]}"
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)
        entries.append(entry)
    return entries


class Faka98Mailbox(BaseMailbox):
    """通过 app.98faka.top 读取 Outlook/Hotmail 邮件验证码。"""

    _lock = threading.Lock()
    supports_realtime_verification = True

    def __init__(
        self,
        *,
        api_url: str = "",
        pool_text: str = "",
        pool_file: str = "",
        state_file: str = "",
        allow_reuse: bool = False,
        folders: str = "inbox,junkemail",
        top: int | str = 20,
        poll_interval: int | str = 4,
        fetch_body: bool = True,
        proxy: str | None = None,
    ):
        raw_api_url = str(api_url or DEFAULT_98FAKA_API_URL).strip() or DEFAULT_98FAKA_API_URL
        if "://" not in raw_api_url:
            raw_api_url = f"https://{raw_api_url.lstrip('/')}"
        self.api_url = raw_api_url.rstrip("/")
        self.pool_text = str(pool_text or "")
        self.pool_file = str(pool_file or "").strip()
        self.state_file = Path(state_file or DEFAULT_STATE_FILE)
        self.allow_reuse = _truthy(allow_reuse)
        folder_text = str(folders or "inbox,junkemail").strip()
        self.folders = [item.strip() for item in re.split(r"[,，\s]+", folder_text) if item.strip()] or ["inbox"]
        self.top = max(_int(top, 20), 1)
        self.poll_interval = max(_int(poll_interval, 4), 1)
        self.fetch_body = _truthy(fetch_body)
        self.proxy = {"http": proxy, "https": proxy} if proxy else None
        self._session = requests.Session()
        if self.proxy:
            self._session.proxies.update(self.proxy)

    @classmethod
    def from_config(cls, config: dict) -> "Faka98Mailbox":
        fetch_body = config.get("faka98_fetch_body", "true")
        if fetch_body in (None, ""):
            fetch_body = "true"
        return cls(
            api_url=config.get("faka98_api_url", ""),
            pool_text=config.get("faka98_pool_text", ""),
            pool_file=config.get("faka98_pool_file", ""),
            state_file=config.get("faka98_state_file", ""),
            allow_reuse=_truthy(config.get("faka98_allow_reuse")),
            folders=config.get("faka98_folders", "inbox,junkemail"),
            top=config.get("faka98_top", 20),
            poll_interval=config.get("faka98_poll_interval", 4),
            fetch_body=_truthy(fetch_body),
            proxy=config.get("proxy") or None,
        )

    def _load_pool_text(self) -> str:
        chunks: list[str] = []
        if self.pool_text.strip():
            chunks.append(self.pool_text)
        if self.pool_file:
            path = Path(self.pool_file).expanduser()
            if not path.exists():
                raise RuntimeError(f"98faka 邮箱池文件不存在: {path}")
            chunks.append(path.read_text(encoding="utf-8-sig"))
        combined = "\n".join(chunks)
        if not combined.strip():
            raise RuntimeError("98faka 邮箱池为空，请粘贴 Outlook 四列格式或配置文件路径")
        return combined

    def _entries(self) -> list[Faka98MailboxEntry]:
        entries = parse_faka98_pool_rows(self._load_pool_text())
        if not entries:
            raise RuntimeError("98faka 邮箱池未解析到有效 Outlook 四列账号")
        return entries

    def _state(self) -> dict:
        try:
            data = json.loads(self.state_file.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {"used": {}}
        except Exception:
            return {"used": {}}

    def _save_state(self, state: dict) -> None:
        self.state_file.parent.mkdir(parents=True, exist_ok=True)
        self.state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")

    def _source_id(self) -> str:
        material = f"{self.pool_file}\n{self.pool_text}".encode("utf-8")
        return hashlib.sha256(material).hexdigest()[:16]

    def _state_key(self, entry: Faka98MailboxEntry) -> str:
        return f"{entry.key}:{entry.refresh_token[:24]}"

    def _available_entry(self) -> Faka98MailboxEntry:
        entries = self._entries()
        used = set((self._state().get("used") or {}).keys())
        for entry in entries:
            if self.allow_reuse or self._state_key(entry) not in used:
                return entry
        raise RuntimeError(f"98faka 邮箱池已用尽: total={len(entries)}")

    def _reserve(self, entry: Faka98MailboxEntry) -> None:
        if self.allow_reuse:
            return
        state = self._state()
        used = dict(state.get("used") or {})
        used[self._state_key(entry)] = {
            "email": entry.email,
            "reserved_at": datetime.now(timezone.utc).isoformat(),
            "source_id": self._source_id(),
        }
        state["used"] = used
        self._save_state(state)

    def release(self, account: MailboxAccount | Faka98MailboxEntry | str) -> bool:
        """Release a previously reserved mailbox back to the local pool.

        This is intended for infrastructure failures that happen before the
        mailbox is actually used by the target platform (for example Camoufox
        failing to start because an OS library is missing). Successful or
        partially submitted registrations should keep the mailbox reserved.
        """
        if self.allow_reuse:
            return False
        if isinstance(account, Faka98MailboxEntry):
            state_key = self._state_key(account)
        elif isinstance(account, str):
            target = account.strip().lower()
            state = self._state()
            matched = [
                key for key, value in dict(state.get("used") or {}).items()
                if key.split(":", 1)[0] == target or str(value.get("email") or "").strip().lower() == target
            ]
            if not matched:
                return False
            state_key = matched[0]
        else:
            try:
                state_key = self._state_key(self._entry_for_account(account))
            except Exception:
                email = str(getattr(account, "email", "") or "").strip().lower()
                if not email:
                    return False
                return self.release(email)

        state = self._state()
        used = dict(state.get("used") or {})
        if state_key not in used:
            return False
        used.pop(state_key, None)
        state["used"] = used
        self._save_state(state)
        return True

    def peek_email(self) -> str:
        return self._available_entry().email

    def get_email(self) -> MailboxAccount:
        with self._lock:
            entry = self._available_entry()
            self._reserve(entry)
        provider_name = "faka98_outlook"
        metadata = {
            "email": entry.email,
            "api_url": self.api_url,
            "source": "98faka_outlook_pool",
            "reserved": not self.allow_reuse,
        }
        return MailboxAccount(
            email=entry.email,
            account_id=entry.account_id,
            extra={
                "mailbox_provider_key": provider_name,
                "provider_account": {
                    "provider_type": "mailbox",
                    "provider_name": provider_name,
                    "login_identifier": entry.email,
                    "display_name": entry.email,
                    "credentials": entry.credentials(),
                    "metadata": metadata,
                },
                "provider_resource": {
                    "provider_type": "mailbox",
                    "provider_name": provider_name,
                    "resource_type": "mailbox",
                    "resource_identifier": entry.account_id,
                    "handle": entry.email,
                    "display_name": entry.email,
                    "metadata": metadata,
                },
            },
        )

    def _entry_for_account(self, account: MailboxAccount) -> Faka98MailboxEntry:
        extra = dict(getattr(account, "extra", {}) or {})
        provider_account = dict(extra.get("provider_account") or {})
        credentials = dict(provider_account.get("credentials") or {})
        if credentials:
            return Faka98MailboxEntry(
                email=str(credentials.get("email") or account.email or ""),
                password=str(credentials.get("password") or ""),
                client_id=str(credentials.get("client_id") or ""),
                refresh_token=str(credentials.get("refresh_token") or ""),
            )
        account_email = str(getattr(account, "email", "") or "").strip().lower()
        for entry in self._entries():
            if entry.key == account_email:
                return entry
        raise RuntimeError(f"98faka 邮箱池未找到账号: {getattr(account, 'email', '')}")

    def _post_json(self, path: str, payload: dict) -> dict:
        response = self._session.post(
            f"{self.api_url}{path}",
            json=payload,
            headers={
                "content-type": "application/json",
                "accept": "application/json",
                "user-agent": "QiaoZ-Reg-Machine/98faka-outlook-mailbox",
            },
            timeout=35,
        )
        try:
            data = response.json()
        except Exception as exc:
            raise RuntimeError(f"98faka 响应不是 JSON: HTTP {response.status_code} {response.text[:300]}") from exc
        if not response.ok:
            raise RuntimeError(f"98faka 请求失败: HTTP {response.status_code} {response.text[:300]}")
        code = data.get("code")
        if code not in (0, 200, "0", "200", None):
            message = str(data.get("message") or data.get("error") or data.get("detail") or data)[:500]
            raise RuntimeError(f"98faka 请求失败: {message}")
        return data

    def _messages_for_folder(self, entry: Faka98MailboxEntry, folder: str) -> list[dict]:
        payload = {
            "email": entry.email,
            "password": entry.password,
            "client_id": entry.client_id,
            "refresh_token": entry.refresh_token,
            "folder": folder,
        }
        data = self._post_json("/api/emails", payload)
        mails = data.get("data") or data.get("emails") or data.get("mails") or []
        mails = list(mails) if isinstance(mails, list) else []
        return mails[: self.top]

    @staticmethod
    def _message_id(mail: dict) -> str:
        return str(
            mail.get("id")
            or mail.get("message_id")
            or mail.get("messageId")
            or mail.get("internetMessageId")
            or mail.get("receivedDateTime")
            or mail.get("received_at")
            or mail.get("subject")
            or ""
        )

    @staticmethod
    def _mail_received_epoch(mail: dict) -> float | None:
        """Return mail received time as unix epoch seconds when the API exposes it.

        98faka 当前返回的 Outlook 时间字段通常是 `date` 或 `received_time`，
        形如 `2026-07-06T07:42` / `2026-07-06T07:42:30Z`。无时区时按 UTC
        处理，因为 Outlook/98faka 接口返回值与服务器 UTC 时间一致。
        """
        for key in (
            "received_time",
            "receivedTime",
            "received_at",
            "receivedDateTime",
            "date",
            "createdDateTime",
        ):
            value = mail.get(key)
            if value in (None, ""):
                continue
            if isinstance(value, (int, float)):
                number = float(value)
                # 兼容毫秒时间戳
                return number / 1000 if number > 10_000_000_000 else number

            text = str(value).strip()
            if not text:
                continue

            try:
                normalised = text.replace("Z", "+00:00")
                parsed = datetime.fromisoformat(normalised)
                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=timezone.utc)
                return parsed.timestamp()
            except Exception:
                pass

            try:
                parsed = parsedate_to_datetime(text)
                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=timezone.utc)
                return parsed.timestamp()
            except Exception:
                continue

        return None

    @staticmethod
    def _message_text(mail: dict) -> str:
        values = [
            mail.get("subject"),
            mail.get("from"),
            mail.get("sender"),
            mail.get("to"),
            mail.get("body_preview"),
            mail.get("bodyPreview"),
            mail.get("preview"),
            mail.get("body"),
            mail.get("body_html"),
            mail.get("htmlBody"),
            mail.get("text"),
            mail.get("content"),
            mail.get("verificationCode"),
        ]
        return " ".join(str(v or "") for v in values)

    @staticmethod
    def _clean_search_text(text: str) -> str:
        cleaned = re.sub(r"<style[^>]*>.*?</style>", " ", text, flags=re.I | re.S)
        cleaned = re.sub(r"<script[^>]*>.*?</script>", " ", cleaned, flags=re.I | re.S)
        cleaned = re.sub(r"<[^>]+>", " ", cleaned)
        cleaned = re.sub(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", " ", cleaned)
        return cleaned

    def _email_body(self, entry: Faka98MailboxEntry, message_id: str) -> dict:
        if not message_id:
            return {}
        try:
            return self._post_json(
                "/api/email-body",
                {
                    "email": entry.email,
                    "message_id": message_id,
                    "client_id": entry.client_id,
                    "refresh_token": entry.refresh_token,
                },
            )
        except Exception:
            return {}

    def _messages(self, account: MailboxAccount) -> list[dict]:
        entry = self._entry_for_account(account)
        merged: list[dict] = []
        seen: set[str] = set()
        errors: list[str] = []
        for folder in self.folders:
            try:
                for mail in self._messages_for_folder(entry, folder):
                    mid = self._message_id(mail)
                    key = mid or json.dumps(mail, sort_keys=True, ensure_ascii=False)[:200]
                    if key in seen:
                        continue
                    seen.add(key)
                    item = dict(mail)
                    item.setdefault("_folder", folder)
                    merged.append(item)
            except Exception as exc:
                errors.append(f"{folder}: {exc}")
        if not merged and errors:
            raise RuntimeError(" | ".join(errors))
        return merged

    def get_current_ids(self, account: MailboxAccount) -> set:
        try:
            entry = self._entry_for_account(account)
            if entry.client_id and entry.refresh_token:
                ids = get_microsoft_current_ids(
                    email=entry.email,
                    client_id=entry.client_id,
                    refresh_token=entry.refresh_token,
                    proxies=self.proxy,
                )
                if ids:
                    return ids
            return {self._message_id(mail) for mail in self._messages(account) if self._message_id(mail)}
        except Exception:
            return set()

    def wait_for_code(
        self,
        account: MailboxAccount,
        keyword: str = "",
        timeout: int = 120,
        before_ids: set = None,
        code_pattern: str = None,
        otp_sent_at: float | None = None,
    ) -> str:
        entry = self._entry_for_account(account)
        if entry.client_id and entry.refresh_token:
            try:
                print(f"[Faka98Mailbox] 使用 Microsoft IMAP IDLE 快速收件: {entry.email}")
                code = wait_for_microsoft_verification_code(
                    email=entry.email,
                    client_id=entry.client_id,
                    refresh_token=entry.refresh_token,
                    timeout=timeout,
                    before_ids=set(before_ids or []),
                    keyword=keyword,
                    code_pattern=code_pattern,
                    otp_sent_at=otp_sent_at,
                    proxies=self.proxy,
                )
                if code:
                    return code
            except Exception as exc:
                print(f"[Faka98Mailbox] Microsoft IMAP IDLE 快速收件失败，fallback 98faka API: {exc}")

        seen = set(before_ids or [])
        pattern = re.compile(code_pattern or r"(?<!#)(?<!\d)(\d{6})(?!\d)")
        start = time.time()
        # Outlook/98faka 的 received_time 可能只有分钟精度，且 OpenAI 会出现
        # “已发送/已存在验证码”复用同一封邮件的情况。若调用方提供了发送时间，
        # 允许读取发送时间附近的邮件，即使其 ID 已在 before_ids 里，避免重试
        # 复用邮箱时把真正可用的 ChatGPT OTP 当作旧邮件跳过。
        sent_threshold = None
        if otp_sent_at is not None:
            try:
                sent_threshold = float(otp_sent_at) - 120
            except Exception:
                sent_threshold = None
        while time.time() - start < timeout:
            for mail in self._messages(account):
                mid = self._message_id(mail)
                seen_before = bool(mid and mid in seen)
                received_at = self._mail_received_epoch(mail)
                allow_seen_by_time = (
                    seen_before
                    and sent_threshold is not None
                    and received_at is not None
                    and received_at >= sent_threshold
                )
                if seen_before and not allow_seen_by_time:
                    continue
                if mid and not seen_before:
                    seen.add(mid)
                text = self._message_text(mail)
                if self.fetch_body and mid:
                    body = self._email_body(entry, mid)
                    text = f"{text} {body.get('body_html') or ''} {body.get('body_preview') or ''}"
                cleaned = self._clean_search_text(text)
                if keyword and keyword.lower() not in cleaned.lower():
                    continue
                match = pattern.search(cleaned)
                if match:
                    return match.group(1) if match.groups() else match.group(0)
            time.sleep(self.poll_interval)
        raise TimeoutError(f"等待验证码超时 ({timeout}s)")

    def wait_for_link(
        self,
        account: MailboxAccount,
        keyword: str = "",
        timeout: int = 120,
        before_ids: set = None,
    ) -> str:
        entry = self._entry_for_account(account)
        seen = set(before_ids or [])
        start = time.time()
        while time.time() - start < timeout:
            for mail in self._messages(account):
                mid = self._message_id(mail)
                if mid and mid in seen:
                    continue
                if mid:
                    seen.add(mid)
                text = self._message_text(mail)
                link = _extract_verification_link(text, keyword)
                if not link and self.fetch_body and mid:
                    body = self._email_body(entry, mid)
                    text = f"{text} {body.get('body_html') or ''} {body.get('body_preview') or ''}"
                    link = _extract_verification_link(text, keyword)
                if link:
                    return link
            time.sleep(self.poll_interval)
        raise TimeoutError(f"等待验证链接超时 ({timeout}s)")
