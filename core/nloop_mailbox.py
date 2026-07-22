"""nloop 邮件取件 provider。

对接 https://email.nloop.cc/ 暴露的取件接口：
- Outlook/Hotmail 四列：email----password----client-id----refresh-token
- iCloud 单列：example@icloud.com
"""

from __future__ import annotations

import hashlib
import json
import re
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

from core.base_mailbox import BaseMailbox, MailboxAccount, _extract_verification_link
from core.local_ms_mailbox import split_local_ms_pool_line
from core.microsoft_imap_mailbox import get_microsoft_current_ids, wait_for_microsoft_verification_code

DEFAULT_NLOOP_API_URL = "https://email.nloop.cc"
DEFAULT_STATE_FILE = Path(__file__).resolve().parent.parent / "data" / ".nloop_mailbox_pool_state.json"


@dataclass(frozen=True)
class NloopMailboxEntry:
    service: str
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
        token = f"{self.service}:{self.key}:{self.refresh_token[:24]}"
        return hashlib.sha256(token.encode("utf-8")).hexdigest()[:24]

    def credentials(self) -> dict[str, str]:
        payload = {
            "service": self.service,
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


def _extract_email(value: str) -> str:
    match = re.search(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", str(value or ""))
    return match.group(0).strip() if match else ""


def _service_from_email(email: str) -> str:
    domain = email.rsplit("@", 1)[-1].lower() if "@" in email else ""
    if domain in {"icloud.com", "me.com", "mac.com"}:
        return "icloud"
    if domain in {"outlook.com", "hotmail.com", "live.com", "msn.com", "passport.com"}:
        return "outlook"
    return "outlook"


def parse_nloop_pool_rows(text: str) -> list[NloopMailboxEntry]:
    entries: list[NloopMailboxEntry] = []
    seen: set[str] = set()
    for raw_line in str(text or "").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or line.startswith("//"):
            continue
        parts = split_local_ms_pool_line(line)
        if not parts:
            continue
        first = _text(parts[0])
        if first.lower() in {"account", "email", "mail", "账号", "邮箱", "郵箱"}:
            continue
        email = _extract_email(first)
        if not email:
            continue
        service = _service_from_email(email)
        entry: NloopMailboxEntry | None = None
        if "----" in line and len(parts) >= 4:
            service = "outlook"
            entry = NloopMailboxEntry(
                service=service,
                email=email,
                password=_text(parts[1]),
                client_id=_text(parts[2]),
                refresh_token=_text("----".join(parts[3:])),
                raw=line,
            )
        elif service == "icloud":
            entry = NloopMailboxEntry(service="icloud", email=email, raw=line)
        elif len(parts) >= 4:
            entry = NloopMailboxEntry(
                service="outlook",
                email=email,
                password=_text(parts[1]),
                client_id=_text(parts[2]),
                refresh_token=_text(parts[3]),
                raw=line,
            )
        if entry is None:
            continue
        dedupe_key = f"{entry.service}:{entry.key}:{entry.refresh_token[:24]}"
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)
        entries.append(entry)
    return entries


class NloopMailbox(BaseMailbox):
    """使用 email.nloop.cc 读取 Outlook/Hotmail/iCloud 邮件。"""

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
        mailbox: str = "all",
        top: int | str = 20,
        poll_interval: int | str = 4,
        proxy: str | None = None,
    ):
        self.api_url = (str(api_url or DEFAULT_NLOOP_API_URL).strip() or DEFAULT_NLOOP_API_URL).rstrip("/")
        self.pool_text = str(pool_text or "")
        self.pool_file = str(pool_file or "").strip()
        self.state_file = Path(state_file or DEFAULT_STATE_FILE)
        self.allow_reuse = bool(allow_reuse)
        self.mailbox = str(mailbox or "all").strip() or "all"
        try:
            self.top = max(int(top), 1)
        except Exception:
            self.top = 20
        try:
            self.poll_interval = max(int(poll_interval), 1)
        except Exception:
            self.poll_interval = 4
        self.proxy = {"http": proxy, "https": proxy} if proxy else None
        self._session = requests.Session()
        if self.proxy:
            self._session.proxies.update(self.proxy)

    @classmethod
    def from_config(cls, config: dict) -> "NloopMailbox":
        return cls(
            api_url=config.get("nloop_api_url", ""),
            pool_text=config.get("nloop_pool_text", ""),
            pool_file=config.get("nloop_pool_file", ""),
            state_file=config.get("nloop_state_file", ""),
            allow_reuse=_truthy(config.get("nloop_allow_reuse")),
            mailbox=config.get("nloop_mailbox", "all"),
            top=config.get("nloop_top", 20),
            poll_interval=config.get("nloop_poll_interval", 4),
            proxy=config.get("proxy") or None,
        )

    def _load_pool_text(self) -> str:
        chunks: list[str] = []
        if self.pool_text.strip():
            chunks.append(self.pool_text)
        if self.pool_file:
            path = Path(self.pool_file).expanduser()
            if not path.exists():
                raise RuntimeError(f"nloop 邮箱池文件不存在: {path}")
            chunks.append(path.read_text(encoding="utf-8-sig"))
        combined = "\n".join(chunks)
        if not combined.strip():
            raise RuntimeError("nloop 邮箱池为空，请粘贴 Outlook 四列或 iCloud 邮箱")
        return combined

    def _entries(self) -> list[NloopMailboxEntry]:
        entries = parse_nloop_pool_rows(self._load_pool_text())
        if not entries:
            raise RuntimeError("nloop 邮箱池未解析到有效邮箱")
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

    def _available_entry(self) -> NloopMailboxEntry:
        entries = self._entries()
        used = set((self._state().get("used") or {}).keys())
        for entry in entries:
            state_key = f"{entry.service}:{entry.key}:{entry.refresh_token[:24]}"
            if self.allow_reuse or state_key not in used:
                return entry
        raise RuntimeError(f"nloop 邮箱池已用尽: total={len(entries)}")

    def _reserve(self, entry: NloopMailboxEntry) -> None:
        if self.allow_reuse:
            return
        state = self._state()
        used = dict(state.get("used") or {})
        state_key = f"{entry.service}:{entry.key}:{entry.refresh_token[:24]}"
        used[state_key] = {
            "email": entry.email,
            "service": entry.service,
            "reserved_at": datetime.now(timezone.utc).isoformat(),
            "source_id": self._source_id(),
        }
        state["used"] = used
        self._save_state(state)

    def peek_email(self) -> str:
        return self._available_entry().email

    def get_email(self) -> MailboxAccount:
        with self._lock:
            entry = self._available_entry()
            self._reserve(entry)
        credentials = entry.credentials()
        provider_name = "nloop_mailbox"
        metadata = {
            "email": entry.email,
            "service": entry.service,
            "api_url": self.api_url,
            "source": "nloop_pool",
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
                    "credentials": credentials,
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

    def _entry_for_account(self, account: MailboxAccount) -> NloopMailboxEntry:
        extra = dict(getattr(account, "extra", {}) or {})
        provider_account = dict(extra.get("provider_account") or {})
        credentials = dict(provider_account.get("credentials") or {})
        if credentials:
            service = str(credentials.get("service") or _service_from_email(account.email)).strip() or "outlook"
            return NloopMailboxEntry(
                service=service,
                email=str(credentials.get("email") or account.email or ""),
                password=str(credentials.get("password") or ""),
                client_id=str(credentials.get("client_id") or ""),
                refresh_token=str(credentials.get("refresh_token") or ""),
            )
        account_email = str(getattr(account, "email", "") or "").strip().lower()
        for entry in self._entries():
            if entry.key == account_email:
                return entry
        raise RuntimeError(f"nloop 邮箱池未找到账号: {getattr(account, 'email', '')}")

    @staticmethod
    def _message_id(mail: dict) -> str:
        return str(
            mail.get("id")
            or mail.get("messageId")
            or mail.get("internetMessageId")
            or mail.get("receivedAt")
            or mail.get("subject")
            or ""
        )

    @staticmethod
    def _message_text(mail: dict) -> str:
        values = [
            mail.get("subject"),
            mail.get("from"),
            mail.get("to"),
            mail.get("preview"),
            mail.get("body"),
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

    @staticmethod
    def _mail_received_epoch(mail: dict) -> float | None:
        for key in (
            "receivedAt",
            "received_at",
            "received_time",
            "receivedDateTime",
            "date",
            "sentDateTime",
        ):
            value = mail.get(key) if isinstance(mail, dict) else None
            if value in (None, ""):
                continue
            if isinstance(value, (int, float)):
                return float(value)
            text = str(value).strip()
            try:
                if text.endswith("Z"):
                    text = text[:-1] + "+00:00"
                parsed = datetime.fromisoformat(text)
                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=timezone.utc)
                return parsed.timestamp()
            except Exception:
                continue
        return None

    def _post_json(self, path: str, payload: dict) -> dict:
        response = self._session.post(
            f"{self.api_url}{path}",
            json=payload,
            headers={"content-type": "application/json", "accept": "application/json"},
            timeout=35,
        )
        try:
            data = response.json()
        except Exception:
            data = {"ok": False, "error": response.text[:400]}
        if not response.ok or not bool(data.get("ok")):
            # iCloud 无邮件时可能返回 502；轮询阶段把它当作空列表。
            if response.status_code in {404, 502}:
                return {"ok": True, "mails": []}
            raise RuntimeError(str(data.get("error") or data.get("detail") or f"HTTP {response.status_code}"))
        return data

    def _messages_for_folder(self, entry: NloopMailboxEntry, folder: str) -> list[dict]:
        if entry.service == "icloud":
            data = self._post_json("/api/icloud/query", {"email": entry.email})
            mails = data.get("mails") if isinstance(data, dict) else []
            return list(mails or []) if isinstance(mails, list) else []
        payload = {
            "email": entry.email,
            "password": entry.password,
            "client_id": entry.client_id,
            "refresh_token": entry.refresh_token,
            "mailbox": folder,
            "mode": "all",
            "top": self.top,
        }
        data = self._post_json("/api/outlook/query", payload)
        mails = data.get("mails") if isinstance(data, dict) else []
        return list(mails or []) if isinstance(mails, list) else []

    def _messages(self, account: MailboxAccount) -> list[dict]:
        entry = self._entry_for_account(account)
        if entry.service == "icloud":
            return self._messages_for_folder(entry, "iCloud")
        folders = ["INBOX", "Junk"] if self.mailbox.lower() == "all" else [self.mailbox]
        merged: list[dict] = []
        seen: set[str] = set()
        for folder in folders:
            try:
                for mail in self._messages_for_folder(entry, folder):
                    mid = self._message_id(mail)
                    key = mid or json.dumps(mail, sort_keys=True, ensure_ascii=False)[:200]
                    if key in seen:
                        continue
                    seen.add(key)
                    if isinstance(mail, dict):
                        mail.setdefault("mailbox", folder)
                        merged.append(mail)
            except Exception:
                continue
        return merged

    def get_current_ids(self, account: MailboxAccount) -> set:
        try:
            entry = self._entry_for_account(account)
            if entry.service != "icloud" and entry.client_id and entry.refresh_token:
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
        if entry.service != "icloud" and entry.client_id and entry.refresh_token:
            try:
                print(f"[NloopMailbox] 使用 Microsoft IMAP IDLE 快速收件: {entry.email}")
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
                print(f"[NloopMailbox] Microsoft IMAP IDLE 快速收件失败，fallback nloop API: {exc}")

        seen = set(before_ids or [])
        min_received_at = None
        if otp_sent_at is not None:
            try:
                min_received_at = float(otp_sent_at) - 5
            except Exception:
                min_received_at = None
        pattern = re.compile(code_pattern or r"(?<!#)(?<!\d)(\d{6})(?!\d)")
        start = time.time()
        last_error = ""
        while time.time() - start < timeout:
            try:
                for mail in self._messages(account):
                    mid = self._message_id(mail)
                    if mid and mid in seen:
                        continue
                    if min_received_at is not None:
                        received_at = self._mail_received_epoch(mail)
                        if received_at is not None and received_at < min_received_at:
                            continue
                    if mid:
                        seen.add(mid)
                    direct = str(mail.get("verificationCode") or "") if isinstance(mail, dict) else ""
                    if direct:
                        return direct
                    text = self._clean_search_text(self._message_text(mail))
                    if keyword and keyword.lower() not in text.lower():
                        continue
                    match = pattern.search(text)
                    if match:
                        return match.group(1) if match.groups() else match.group(0)
            except Exception as exc:
                last_error = str(exc)
            time.sleep(self.poll_interval)
        suffix = f": {last_error}" if last_error else ""
        raise TimeoutError(f"等待验证码超时 ({timeout}s){suffix}")

    def wait_for_link(
        self,
        account: MailboxAccount,
        keyword: str = "",
        timeout: int = 120,
        before_ids: set = None,
    ) -> str:
        seen = set(before_ids or [])
        start = time.time()
        last_error = ""
        while time.time() - start < timeout:
            try:
                for mail in self._messages(account):
                    mid = self._message_id(mail)
                    if mid and mid in seen:
                        continue
                    if mid:
                        seen.add(mid)
                    link = _extract_verification_link(self._message_text(mail), keyword)
                    if link:
                        return link
            except Exception as exc:
                last_error = str(exc)
            time.sleep(self.poll_interval)
        suffix = f": {last_error}" if last_error else ""
        raise TimeoutError(f"等待验证链接超时 ({timeout}s){suffix}")
