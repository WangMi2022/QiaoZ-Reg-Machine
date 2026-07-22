from __future__ import annotations

from infrastructure.provider_definitions_repository import ProviderDefinitionsRepository
from infrastructure.provider_settings_repository import ProviderSettingsRepository

HOTMAIL_OUTLOOK_PROVIDER_KEY = "local_ms_pool"


class ProviderSettingsService:
    def __init__(self, repository: ProviderSettingsRepository | None = None):
        self.repository = repository or ProviderSettingsRepository()
        self.definitions = ProviderDefinitionsRepository()

    def list_settings(self, provider_type: str) -> list[dict]:
        items = self.repository.list_by_type(provider_type)
        return [self._serialize(item) for item in items]

    def save_setting(self, payload: dict) -> dict:
        item = self.repository.save(
            setting_id=payload.get("id"),
            provider_type=str(payload.get("provider_type") or ""),
            provider_key=str(payload.get("provider_key") or ""),
            display_name=str(payload.get("display_name") or ""),
            auth_mode=str(payload.get("auth_mode") or ""),
            enabled=bool(payload.get("enabled", True)),
            is_default=bool(payload.get("is_default", False)),
            config=dict(payload.get("config") or {}),
            auth=dict(payload.get("auth") or {}),
            metadata=dict(payload.get("metadata") or {}),
        )
        return {
            "ok": True,
            "item": self._serialize(item),
        }

    def delete_setting(self, setting_id: int) -> dict:
        return {"ok": self.repository.delete(setting_id)}

    def get_catalog_options(self) -> dict:
        return {
            "mailbox_settings": self.list_settings("mailbox"),
            "captcha_settings": self.list_settings("captcha"),
            "sms_settings": self.list_settings("sms"),
            "captcha_policy": self.get_captcha_policy(),
        }

    def get_captcha_policy(self) -> dict:
        browser_default = self.repository.get_default_provider_key("captcha")
        protocol_order = self.repository.get_enabled_captcha_order()
        return {
            "protocol_mode": "auto_first_enabled_remote",
            "protocol_order": protocol_order,
            "browser_mode": browser_default,
        }

    def import_hotmail_outlook_pool(
        self,
        *,
        text: str,
        mode: str = "append",
        set_default: bool = True,
        allow_reuse: bool | None = None,
    ) -> dict:
        """导入 Hotmail/Outlook 四列邮箱池到 local_ms_pool provider 配置。

        支持 GuJumpgate 四列格式：
            email----password----client_id----refresh_token
        也复用 core.local_ms_mailbox 中已有的旧通用格式解析器，确保 UI 导入、
        provider 测试和运行时收码使用同一套解析规则。
        """
        from core.local_ms_mailbox import parse_local_ms_pool_rows

        normalized_mode = str(mode or "append").strip().lower()
        if normalized_mode not in {"append", "replace"}:
            raise ValueError("导入模式仅支持 append 或 replace")

        imported_text = str(text or "").strip()
        incoming_entries = parse_local_ms_pool_rows(imported_text)
        if not incoming_entries:
            raise ValueError("未解析到有效 Hotmail/Outlook 邮箱；请检查四列格式：邮箱----密码----ClientId----RefreshToken")

        definition = self.definitions.get_by_key("mailbox", HOTMAIL_OUTLOOK_PROVIDER_KEY)
        if not definition:
            raise ValueError("未找到 Hotmail/Outlook 本地导入 provider 定义")

        existing = self.repository.get_by_key("mailbox", HOTMAIL_OUTLOOK_PROVIDER_KEY)
        existing_config = existing.get_config() if existing else {}
        existing_auth = existing.get_auth() if existing else {}
        existing_metadata = existing.get_metadata() if existing else {}
        existing_text = str(
            existing_auth.get("local_ms_pool_text")
            or existing_config.get("local_ms_pool_text")
            or ""
        ).strip()

        imported_entries = list(incoming_entries)
        skipped_duplicates = 0
        if normalized_mode == "append" and existing_text:
            existing_entries = parse_local_ms_pool_rows(existing_text)
            seen_keys = {entry.key for entry in existing_entries}
            imported_entries = [entry for entry in incoming_entries if entry.key not in seen_keys]
            skipped_duplicates = len(incoming_entries) - len(imported_entries)
            next_lines = [line for line in existing_text.splitlines() if line.strip()]
            next_lines.extend(_format_local_ms_pool_entry(entry) for entry in imported_entries)
        else:
            next_lines = [_format_local_ms_pool_entry(entry) for entry in incoming_entries]

        next_text = "\n".join(line for line in next_lines if line.strip()).strip()
        if not next_text:
            raise ValueError("导入结果为空")

        next_config = dict(existing_config)
        next_config.pop("local_ms_pool_text", None)
        if allow_reuse is not None:
            next_config["local_ms_pool_allow_reuse"] = "true" if allow_reuse else "false"
        next_auth = dict(existing_auth)
        next_auth["local_ms_pool_text"] = next_text

        has_default_mailbox = bool(self.repository.get_default_provider_key("mailbox"))
        should_set_default = bool(set_default or (existing and existing.is_default) or not has_default_mailbox)
        item = self.repository.save(
            setting_id=int(existing.id) if existing and existing.id else None,
            provider_type="mailbox",
            provider_key=HOTMAIL_OUTLOOK_PROVIDER_KEY,
            display_name=(existing.display_name if existing else "") or definition.label,
            auth_mode=(existing.auth_mode if existing else "") or definition.default_auth_mode or "pool",
            enabled=True,
            is_default=should_set_default,
            config=next_config,
            auth=next_auth,
            metadata=existing_metadata,
        )

        total_entries = parse_local_ms_pool_rows(next_text)
        return {
            "ok": True,
            "provider_key": HOTMAIL_OUTLOOK_PROVIDER_KEY,
            "mode": normalized_mode,
            "parsed": len(incoming_entries),
            "imported": len(imported_entries),
            "skipped_duplicates": skipped_duplicates,
            "total": len(total_entries),
            "graph_ready": sum(1 for entry in total_entries if entry.graph_ready),
            "imap_ready": sum(1 for entry in total_entries if entry.imap_ready),
            "setting": self._serialize(item),
            "message": f"已导入 {len(imported_entries)} 个 Hotmail/Outlook 邮箱，当前账号池共 {len(total_entries)} 个",
        }

    def _serialize(self, item) -> dict:
        definition = self.definitions.get_by_key(item.provider_type, item.provider_key)
        auth = item.get_auth()
        auth_modes = definition.get_auth_modes() if definition else []
        fields = definition.get_fields() if definition else []
        return {
            "id": int(item.id or 0),
            "provider_type": item.provider_type,
            "provider_key": item.provider_key,
            "display_name": item.display_name,
            "catalog_label": definition.label if definition else item.provider_key,
            "description": definition.description if definition else "",
            "driver_type": definition.driver_type if definition else "",
            "auth_mode": item.auth_mode,
            "auth_modes": auth_modes,
            "enabled": bool(item.enabled),
            "is_default": bool(item.is_default),
            "is_builtin": bool(getattr(definition, "is_builtin", False)) if definition else False,
            "category": str(getattr(definition, "category", "") or "") if definition else "",
            "fields": fields,
            "config": item.get_config(),
            "auth": auth,
            "auth_preview": {key: self._preview_secret(value) for key, value in auth.items()},
            "metadata": item.get_metadata(),
        }

    @staticmethod
    def _preview_secret(value: str) -> str:
        text = str(value or "")
        if not text:
            return ""
        if len(text) <= 10:
            return text
        return f"{text[:6]}...{text[-4:]}"


def _format_local_ms_pool_entry(entry: "LocalMicrosoftMailboxEntry") -> str:
    raw = str(getattr(entry, "raw", "") or "").strip()
    if raw:
        return raw
    if entry.graph_ready:
        return "----".join([entry.email, entry.password, entry.client_id, entry.refresh_token])
    return "----".join([entry.email, entry.password])
