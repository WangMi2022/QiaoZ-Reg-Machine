from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from application.email_groups import EmailGroupsService
from core.local_ms_mailbox import LocalMicrosoftMailboxEntry, LocalMicrosoftMailboxPool, parse_local_ms_pool_rows
from infrastructure.provider_settings_repository import ProviderSettingsRepository


SUPPORTED_PROVIDER_KEYS = {"local_ms_pool", "local_ms"}
DEFAULT_PROVIDER_KEY = "local_ms_pool"
MAX_CHECK_LIMIT = 500
MAX_CONCURRENCY = 20


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _truthy(value: object) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "on", "y"}


def _normalize_provider_key(provider_key: str) -> str:
    key = str(provider_key or DEFAULT_PROVIDER_KEY).strip() or DEFAULT_PROVIDER_KEY
    if key not in SUPPORTED_PROVIDER_KEYS:
        raise ValueError("当前测活仅支持 Hotmail/Outlook 本地导入邮箱池")
    return DEFAULT_PROVIDER_KEY


def _entry_public(entry: LocalMicrosoftMailboxEntry) -> dict:
    return {
        "email": entry.email,
        "source_format": entry.source_format,
        "graph_ready": bool(entry.graph_ready),
        "imap_ready": bool(entry.imap_ready),
        "method": "graph" if entry.graph_ready else "imap" if entry.imap_ready else "none",
    }


def _format_pool_entry(entry: LocalMicrosoftMailboxEntry) -> str:
    raw = str(getattr(entry, "raw", "") or "").strip()
    if raw:
        return raw
    if entry.graph_ready:
        return "----".join([entry.email, entry.password, entry.client_id, entry.refresh_token])
    return "----".join([entry.email, entry.password])


class MailboxLivenessService:
    def __init__(self, settings: ProviderSettingsRepository | None = None):
        self.settings = settings or ProviderSettingsRepository()
        self.email_groups = EmailGroupsService()

    def _runtime_settings(self, provider_key: str) -> dict:
        key = _normalize_provider_key(provider_key)
        return self.settings.resolve_runtime_settings("mailbox", key, {})

    def _pool_text_from_settings(self, provider_key: str) -> tuple[str, dict]:
        runtime = self._runtime_settings(provider_key)
        chunks: list[str] = []
        pool_text = str(runtime.get("local_ms_pool_text") or "")
        if pool_text.strip():
            chunks.append(pool_text)
        pool_file = str(runtime.get("local_ms_pool_file") or "").strip()
        if pool_file:
            path = Path(pool_file).expanduser()
            if not path.exists():
                raise ValueError(f"邮箱池文件不存在: {path}")
            chunks.append(path.read_text(encoding="utf-8-sig"))
        combined = "\n".join(chunks)
        if not combined.strip():
            raise ValueError("未配置 Hotmail/Outlook 邮箱池，请先在邮箱服务中导入")
        return combined, runtime

    def _entries(self, *, provider_key: str, source: str, text: str) -> tuple[list[LocalMicrosoftMailboxEntry], dict]:
        normalized_source = str(source or "settings").strip().lower()
        if normalized_source == "text":
            runtime = self._runtime_settings(provider_key)
            pool_text = str(text or "")
        else:
            pool_text, runtime = self._pool_text_from_settings(provider_key)
        entries = parse_local_ms_pool_rows(pool_text)
        if not entries:
            raise ValueError("未解析到有效 Hotmail/Outlook 邮箱")
        return entries, runtime

    def pool_summary(self, *, provider_key: str = DEFAULT_PROVIDER_KEY) -> dict:
        entries, runtime = self._entries(provider_key=provider_key, source="settings", text="")
        return {
            "ok": True,
            "provider_key": DEFAULT_PROVIDER_KEY,
            "total": len(entries),
            "graph_ready": sum(1 for entry in entries if entry.graph_ready),
            "imap_ready": sum(1 for entry in entries if entry.imap_ready),
            "allow_reuse": _truthy(runtime.get("local_ms_pool_allow_reuse")),
            "entries": [_entry_public(entry) for entry in entries],
        }

    def _save_pool_text(self, *, next_text: str, clear_file: bool = False) -> dict:
        existing = self.settings.get_by_key("mailbox", DEFAULT_PROVIDER_KEY)
        if not existing:
            raise ValueError("未找到 Hotmail/Outlook 本地邮箱池 provider 配置")
        config = existing.get_config()
        auth = existing.get_auth()
        metadata = existing.get_metadata()
        config.pop("local_ms_pool_text", None)
        if clear_file:
            config["local_ms_pool_file"] = ""
            auth["local_ms_pool_file"] = ""
        auth["local_ms_pool_text"] = str(next_text or "").strip()
        item = self.settings.save(
            setting_id=int(existing.id) if existing.id else None,
            provider_type="mailbox",
            provider_key=DEFAULT_PROVIDER_KEY,
            display_name=existing.display_name or "Hotmail/Outlook 本地邮箱池",
            auth_mode=existing.auth_mode or "pool",
            enabled=bool(existing.enabled),
            is_default=bool(existing.is_default),
            config=config,
            auth=auth,
            metadata=metadata,
        )
        entries = parse_local_ms_pool_rows(auth["local_ms_pool_text"])
        return {
            "ok": True,
            "provider_key": DEFAULT_PROVIDER_KEY,
            "total": len(entries),
            "graph_ready": sum(1 for entry in entries if entry.graph_ready),
            "imap_ready": sum(1 for entry in entries if entry.imap_ready),
            "setting_id": int(item.id or 0),
        }

    def delete_pool_entry(self, *, email: str) -> dict:
        target = str(email or "").strip().lower()
        if not target:
            raise ValueError("请选择要删除的邮箱")
        existing = self.settings.get_by_key("mailbox", DEFAULT_PROVIDER_KEY)
        if not existing:
            raise ValueError("未找到 Hotmail/Outlook 本地邮箱池 provider 配置")
        config = existing.get_config()
        auth = existing.get_auth()
        pool_text = str(auth.get("local_ms_pool_text") or config.get("local_ms_pool_text") or "").strip()
        if not pool_text:
            raise ValueError("当前邮箱池来自文件配置，无法在页面单条删除；请清空邮箱池或编辑源文件")
        entries = parse_local_ms_pool_rows(pool_text)
        next_entries = [entry for entry in entries if entry.key != target]
        deleted = len(entries) - len(next_entries)
        if deleted <= 0:
            raise ValueError("邮箱不存在或已被删除")
        next_text = "\n".join(_format_pool_entry(entry) for entry in next_entries if entry.email).strip()
        result = self._save_pool_text(next_text=next_text)
        result.update({"deleted": deleted, "email": target})
        return result

    def clear_pool(self) -> dict:
        existing = self.settings.get_by_key("mailbox", DEFAULT_PROVIDER_KEY)
        if not existing:
            raise ValueError("未找到 Hotmail/Outlook 本地邮箱池 provider 配置")
        before_text, _runtime = self._pool_text_from_settings(DEFAULT_PROVIDER_KEY)
        before_count = len(parse_local_ms_pool_rows(before_text))
        result = self._save_pool_text(next_text="", clear_file=True)
        result.update({"deleted": before_count})
        return result

    def check(
        self,
        *,
        provider_key: str = DEFAULT_PROVIDER_KEY,
        source: str = "settings",
        text: str = "",
        limit: int = 100,
        concurrency: int = 5,
        read_messages: bool = True,
        group_batch_id: int | None = None,
        group_category: str = "",
    ) -> dict:
        if str(source or "").strip().lower() == "email_group":
            return self.check_email_group(
                batch_id=group_batch_id,
                category=group_category,
                limit=limit,
            )

        entries, runtime = self._entries(provider_key=provider_key, source=source, text=text)
        requested_limit = max(int(limit or 100), 1)
        check_limit = min(requested_limit, MAX_CHECK_LIMIT, len(entries))
        entries = entries[:check_limit]
        workers = min(max(int(concurrency or 1), 1), MAX_CONCURRENCY, len(entries))
        pool = LocalMicrosoftMailboxPool(
            pool_text="",
            pool_file="",
            state_file=str(runtime.get("local_ms_pool_state_file") or ""),
            graph_scope=str(runtime.get("local_ms_graph_scope") or ""),
            allow_reuse=True,
            proxy=runtime.get("proxy") or None,
        )

        def check_one(entry: LocalMicrosoftMailboxEntry) -> dict:
            started = time.perf_counter()
            method = "graph" if entry.graph_ready else "imap" if entry.imap_ready else "none"
            base = {
                **_entry_public(entry),
                "ok": False,
                "status": "dead",
                "latency_ms": 0,
                "message": "",
                "checked_at": _utcnow_iso(),
            }
            try:
                if method == "none":
                    base["status"] = "unsupported"
                    base["message"] = "缺少 Client Id + Refresh Token，也没有可用 IMAP 配置"
                    return base
                if method == "graph":
                    if read_messages:
                        messages = pool._graph_messages(entry)
                        base["message"] = f"Microsoft Graph 读信成功，最近邮件 {len(messages)} 封"
                    else:
                        pool._graph_access_token(entry)
                        base["message"] = "Microsoft Graph refresh_token 有效"
                else:
                    messages = pool._imap_messages(entry)
                    base["message"] = f"IMAP 登录并读取成功，最近邮件 {len(messages)} 封"
                base["ok"] = True
                base["status"] = "alive"
                return base
            except Exception as exc:
                base["message"] = str(exc)[:500]
                return base
            finally:
                base["latency_ms"] = int((time.perf_counter() - started) * 1000)

        started_all = time.perf_counter()
        with ThreadPoolExecutor(max_workers=workers) as executor:
            results = list(executor.map(check_one, entries))

        alive = sum(1 for item in results if item.get("ok"))
        unsupported = sum(1 for item in results if item.get("status") == "unsupported")
        dead = len(results) - alive - unsupported
        return {
            "ok": True,
            "provider_key": DEFAULT_PROVIDER_KEY,
            "source": str(source or "settings"),
            "total": len(entries),
            "checked": len(results),
            "alive": alive,
            "dead": dead,
            "unsupported": unsupported,
            "concurrency": workers,
            "duration_ms": int((time.perf_counter() - started_all) * 1000),
            "results": results,
        }

    def check_email_group(
        self,
        *,
        batch_id: int | None,
        category: str,
        limit: int = 100,
    ) -> dict:
        if not batch_id:
            raise ValueError("请选择邮箱分组批次")
        if not str(category or "").strip():
            raise ValueError("请选择邮箱分组类别")

        started_all = time.perf_counter()
        group_result = self.email_groups.check_liveness(
            category=category,
            batch_id=int(batch_id),
            limit=limit,
        )
        items = group_result.get("items") or []
        results = []
        for item in items:
            status = str(item.get("liveness_status") or "unknown")
            results.append({
                "item_id": item.get("id"),
                "email": item.get("email") or "",
                "source_format": "email_group",
                "graph_ready": False,
                "imap_ready": False,
                "method": "mx",
                "ok": status == "alive",
                "status": status,
                "latency_ms": int(item.get("liveness_latency_ms") or 0),
                "message": item.get("liveness_message") or "",
                "checked_at": item.get("liveness_checked_at") or _utcnow_iso(),
                "batch_id": item.get("batch_id"),
                "category": item.get("category"),
                "category_label": item.get("category_label"),
                "domain": item.get("domain"),
            })

        alive = sum(1 for item in results if item.get("status") == "alive")
        dead = sum(1 for item in results if item.get("status") == "dead")
        unknown = len(results) - alive - dead
        return {
            "ok": True,
            "provider_key": "email_group",
            "source": "email_group",
            "group_batch_id": int(batch_id),
            "group_category": str(category or ""),
            "group_category_label": group_result.get("category_label") or "",
            "total": len(results),
            "checked": len(results),
            "alive": alive,
            "dead": dead,
            "unknown": unknown,
            "unsupported": 0,
            "concurrency": 1,
            "duration_ms": int((time.perf_counter() - started_all) * 1000),
            "results": results,
            "batch": group_result.get("batch"),
        }
