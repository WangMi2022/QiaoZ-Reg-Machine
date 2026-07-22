from __future__ import annotations

import re
import time
from datetime import datetime
from typing import Any

from sqlmodel import Session, desc, select

from application.email_groups import CATEGORY_LABELS, CATEGORY_ORDER, EmailGroupsService, classify_email_domain
from core.db import EmailFissionAliasModel, EmailFissionBatchModel, EmailGroupItemModel, engine


MAX_GMAIL_ALIAS_COUNT = 5
MAX_ALIAS_COUNT_PER_EMAIL = MAX_GMAIL_ALIAS_COUNT
EMAIL_ADDRESS_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", re.IGNORECASE)
GMAIL_ADDRESS_RE = re.compile(r"[A-Za-z0-9._%+\-]+@(gmail\.com|googlemail\.com)", re.IGNORECASE)

FISSION_PROVIDER_ORDER = list(CATEGORY_ORDER)
FISSION_PROVIDER_LABELS = dict(CATEGORY_LABELS)
PROVIDER_ALIASES = {
    "": "gmail",
    "google": "gmail",
    "googlemail": "gmail",
    "gmail": "gmail",
    "outlook": "outlook",
    "hotmail": "hotline",
    "hotline": "hotline",
    "live": "hotline",
    "icloud": "icloud",
    "apple": "icloud",
    "third": "third_party",
    "thirdparty": "third_party",
    "third_party": "third_party",
    "other": "third_party",
    "三方": "third_party",
}


def _iso(value: datetime | None) -> str:
    return value.isoformat() if value else ""


def _current_unix_timestamp() -> int:
    return int(time.time())


def _normalize_provider(provider: str | None) -> str:
    key = str(provider or "gmail").strip().lower()
    normalized = PROVIDER_ALIASES.get(key, key)
    if normalized not in FISSION_PROVIDER_ORDER:
        raise ValueError("邮箱裂变渠道不存在")
    return normalized


def _provider_label(provider: str) -> str:
    return FISSION_PROVIDER_LABELS.get(provider, provider)


def _provider_matches_email(provider: str, email_category: str) -> bool:
    if provider == "third_party":
        return email_category == "third_party"
    return email_category == provider


def _parse_email_address(value: str, provider: str) -> dict[str, Any]:
    source_email = str(value or "").strip().lower()
    match = re.fullmatch(r"([^@\s]+)@([A-Za-z0-9.\-]+\.[A-Za-z]{2,})", source_email)
    if not match:
        raise ValueError(f"邮箱地址无效: {value}")

    domain = match.group(2).lower()
    category = classify_email_domain(domain)
    if not _provider_matches_email(provider, category):
        raise ValueError(f"邮箱不属于 {_provider_label(provider)} 渠道: {value}")

    local = match.group(1).split("+", 1)[0]
    if not local:
        raise ValueError(f"邮箱用户名不能为空: {value}")

    if provider == "gmail":
        canonical_local = local.replace(".", "")
        if not canonical_local:
            raise ValueError(f"Gmail 用户名不能为空: {value}")
        if not re.fullmatch(r"[a-z0-9]+", canonical_local):
            raise ValueError(f"Gmail 用户名仅支持字母、数字和点号: {value}")
        generated_domain = "gmail.com"
        canonical_email = f"{canonical_local}@gmail.com"
    else:
        canonical_local = local
        generated_domain = domain
        canonical_email = f"{canonical_local}@{domain}"

    return {
        "source_email": source_email,
        "canonical_local": canonical_local,
        "canonical_email": canonical_email,
        "domain": domain,
        "generated_domain": generated_domain,
        "category": category,
        "provider": provider,
    }


def parse_email_group(text: str, provider: str = "gmail") -> tuple[list[dict[str, Any]], list[str]]:
    """从文本中提取指定渠道邮箱，并按规范邮箱去重。"""

    normalized_provider = _normalize_provider(provider)
    raw = str(text or "").strip()
    if not raw:
        return [], []

    pattern = GMAIL_ADDRESS_RE if normalized_provider == "gmail" else EMAIL_ADDRESS_RE
    candidates = [match.group(0) for match in pattern.finditer(raw)]
    if not candidates and "@" in raw:
        candidates = re.split(r"[\s,;，；]+", raw)

    parsed: list[dict[str, Any]] = []
    invalid: list[str] = []
    seen: set[str] = set()

    for candidate in candidates:
        item = str(candidate or "").strip().strip('"').strip("'")
        if not item:
            continue
        try:
            parsed_item = _parse_email_address(item, normalized_provider)
        except ValueError:
            invalid.append(item)
            continue
        key = parsed_item["canonical_email"]
        if key in seen:
            continue
        seen.add(key)
        parsed.append(parsed_item)

    return parsed, invalid


# 向后兼容旧调用点 / 老命名。
def parse_gmail_group(text: str) -> tuple[list[dict[str, Any]], list[str]]:
    return parse_email_group(text, "gmail")


def _batch_public(batch: EmailFissionBatchModel, aliases: list[EmailFissionAliasModel] | None = None) -> dict[str, Any]:
    payload = {
        "id": batch.id,
        "provider": batch.provider,
        "provider_label": _provider_label(batch.provider),
        "source_count": batch.source_count,
        "alias_count": batch.alias_count,
        "count_per_email": batch.count_per_email,
        "unix_timestamp": batch.unix_timestamp,
        "source_text": batch.source_text,
        "status": batch.status,
        "metadata": batch.get_metadata(),
        "created_at": _iso(batch.created_at),
        "updated_at": _iso(batch.updated_at),
    }
    if aliases is not None:
        payload["aliases"] = [_alias_public(item) for item in aliases]
    return payload


def _alias_public(item: EmailFissionAliasModel) -> dict[str, Any]:
    return {
        "id": item.id,
        "batch_id": item.batch_id,
        "provider": item.provider,
        "provider_label": _provider_label(item.provider),
        "source_email": item.source_email,
        "canonical_email": item.canonical_email,
        "generated_email": item.generated_email,
        "local_part": item.local_part,
        "unix_timestamp": item.unix_timestamp,
        "sequence": item.sequence,
        "status": item.status,
        "account_id": item.account_id,
        "account_platform": item.account_platform,
        "account_email": item.account_email,
        "source_group_item_id": item.source_group_item_id,
        "source_group_batch_id": item.source_group_batch_id,
        "source_group_category": item.source_group_category,
        "note": item.note,
        "metadata": item.get_metadata(),
        "created_at": _iso(item.created_at),
        "updated_at": _iso(item.updated_at),
    }


def _generated_local_part(source: dict[str, Any], timestamp: int, sequence: int) -> str:
    return f"{source['canonical_local']}+{timestamp}{sequence}"


class EmailFissionService:
    def generate(
        self,
        *,
        source_emails_text: str = "",
        count_per_email: int = MAX_ALIAS_COUNT_PER_EMAIL,
        unix_timestamp: int | None = None,
        provider: str = "gmail",
        group_batch_id: int | None = None,
        group_category: str = "",
        group_item_ids: list[int] | None = None,
    ) -> dict[str, Any]:
        selected_provider = _normalize_provider(group_category or provider)
        count = min(max(int(count_per_email or MAX_ALIAS_COUNT_PER_EMAIL), 1), MAX_ALIAS_COUNT_PER_EMAIL)
        timestamp = int(unix_timestamp or _current_unix_timestamp())
        if timestamp <= 0:
            timestamp = _current_unix_timestamp()

        with Session(engine) as session:
            if group_item_ids:
                sources, invalid, source_text = self._sources_from_group_items(
                    session=session,
                    provider=selected_provider,
                    group_item_ids=group_item_ids,
                    group_batch_id=group_batch_id,
                    group_category=group_category,
                )
                source_mode = "email_group"
            else:
                sources, invalid = parse_email_group(source_emails_text, selected_provider)
                source_text = str(source_emails_text or "")
                source_mode = "manual_text"

            if not sources:
                raise ValueError(f"未解析到有效 {_provider_label(selected_provider)} 主邮箱")

            batch = EmailFissionBatchModel(
                provider=selected_provider,
                source_count=len(sources),
                alias_count=len(sources) * count,
                count_per_email=count,
                unix_timestamp=timestamp,
                source_text=source_text,
                status="generated",
            )
            batch_metadata: dict[str, Any] = {
                "invalid_inputs": invalid,
                "source_emails": [item["source_email"] for item in sources],
                "canonical_emails": [item["canonical_email"] for item in sources],
                "provider": selected_provider,
                "provider_label": _provider_label(selected_provider),
                "source_mode": source_mode,
                "max_alias_count_per_email": MAX_ALIAS_COUNT_PER_EMAIL,
            }
            if source_mode == "email_group":
                batch_metadata.update({
                    "group_batch_id": group_batch_id,
                    "group_category": group_category or selected_provider,
                    "group_item_ids": [int(item.get("group_item_id") or 0) for item in sources if item.get("group_item_id")],
                })
            batch.set_metadata(batch_metadata)
            session.add(batch)
            session.commit()
            session.refresh(batch)

            aliases: list[EmailFissionAliasModel] = []
            for source in sources:
                for sequence in range(1, count + 1):
                    local_part = _generated_local_part(source, timestamp, sequence)
                    generated_email = f"{local_part}@{source['generated_domain']}"
                    alias = EmailFissionAliasModel(
                        batch_id=int(batch.id or 0),
                        provider=selected_provider,
                        source_email=source["source_email"],
                        canonical_email=source["canonical_email"],
                        generated_email=generated_email,
                        local_part=local_part,
                        unix_timestamp=timestamp,
                        sequence=sequence,
                        status="generated",
                        source_group_item_id=source.get("group_item_id"),
                        source_group_batch_id=group_batch_id if source_mode == "email_group" else None,
                        source_group_category=(group_category or selected_provider) if source_mode == "email_group" else "",
                        note=f"{_provider_label(selected_provider)} Unix 时间戳标签 #{sequence}",
                    )
                    alias.set_metadata({
                        "source_domain": source.get("domain", ""),
                        "source_category": source.get("category", selected_provider),
                        "source_group_item_id": source.get("group_item_id"),
                        "source_group_batch_id": group_batch_id if source_mode == "email_group" else None,
                    })
                    aliases.append(alias)
                    session.add(alias)
            session.commit()
            for alias in aliases:
                session.refresh(alias)

            return {
                "ok": True,
                "batch": _batch_public(batch, aliases),
                "invalid_inputs": invalid,
            }

    def _sources_from_group_items(
        self,
        *,
        session: Session,
        provider: str,
        group_item_ids: list[int],
        group_batch_id: int | None = None,
        group_category: str = "",
    ) -> tuple[list[dict[str, Any]], list[str], str]:
        clean_ids: list[int] = []
        seen: set[int] = set()
        for raw_id in group_item_ids or []:
            try:
                item_id = int(raw_id)
            except Exception:
                continue
            if item_id <= 0 or item_id in seen:
                continue
            seen.add(item_id)
            clean_ids.append(item_id)
        if not clean_ids:
            raise ValueError("请先选择需要裂变的邮箱")

        fissioned = self._fissioned_source_records(session, clean_ids)
        if fissioned:
            preview = "、".join(str(item_id) for item_id in sorted(fissioned)[:5])
            suffix = "..." if len(fissioned) > 5 else ""
            raise ValueError(f"已选择 {len(fissioned)} 个已裂变邮箱，无法重复裂变，请取消选择后重试: {preview}{suffix}")

        items = session.exec(
            select(EmailGroupItemModel).where(EmailGroupItemModel.id.in_(clean_ids))  # type: ignore[attr-defined]
        ).all()
        by_id = {int(item.id or 0): item for item in items}

        sources: list[dict[str, Any]] = []
        invalid: list[str] = []
        source_lines: list[str] = []
        seen_canonical: set[str] = set()
        normalized_group_category = str(group_category or provider).strip()

        for item_id in clean_ids:
            item = by_id.get(item_id)
            if not item:
                invalid.append(f"邮箱分组明细不存在: {item_id}")
                continue
            if group_batch_id and int(item.batch_id) != int(group_batch_id):
                invalid.append(f"邮箱不属于当前批次: {item.email}")
                continue
            if normalized_group_category and item.category != normalized_group_category:
                invalid.append(f"邮箱不属于当前渠道分组: {item.email}")
                continue
            try:
                parsed_item = _parse_email_address(item.email, provider)
            except ValueError as exc:
                invalid.append(str(exc))
                continue
            key = parsed_item["canonical_email"]
            if key in seen_canonical:
                continue
            seen_canonical.add(key)
            parsed_item["group_item_id"] = int(item.id or 0)
            parsed_item["group_batch_id"] = int(item.batch_id)
            sources.append(parsed_item)
            source_lines.append(item.email)

        return sources, invalid, "\n".join(source_lines)

    def _fissioned_source_records(self, session: Session, item_ids: list[int]) -> dict[int, dict[str, Any]]:
        clean_ids = [int(item_id) for item_id in item_ids if int(item_id) > 0]
        if not clean_ids:
            return {}
        aliases = session.exec(
            select(EmailFissionAliasModel)
            .where(EmailFissionAliasModel.source_group_item_id.in_(clean_ids))  # type: ignore[attr-defined]
            .order_by(desc(EmailFissionAliasModel.created_at), desc(EmailFissionAliasModel.id))
        ).all()
        records: dict[int, dict[str, Any]] = {}
        for alias in aliases:
            item_id = int(alias.source_group_item_id or 0)
            if item_id <= 0:
                continue
            current = records.get(item_id)
            if current is None:
                records[item_id] = {
                    "fissioned": True,
                    "source_group_item_id": item_id,
                    "source_group_batch_id": alias.source_group_batch_id,
                    "source_group_category": alias.source_group_category,
                    "fission_batch_id": alias.batch_id,
                    "provider": alias.provider,
                    "provider_label": _provider_label(alias.provider),
                    "alias_count": 1,
                    "latest_generated_email": alias.generated_email,
                    "created_at": _iso(alias.created_at),
                }
            else:
                current["alias_count"] = int(current.get("alias_count") or 0) + 1
        return records

    def source_status(self, *, item_ids: list[int]) -> dict[str, Any]:
        clean_ids: list[int] = []
        seen: set[int] = set()
        for raw_id in item_ids or []:
            try:
                item_id = int(raw_id)
            except Exception:
                continue
            if item_id <= 0 or item_id in seen:
                continue
            seen.add(item_id)
            clean_ids.append(item_id)
        with Session(engine) as session:
            records = self._fissioned_source_records(session, clean_ids)
            return {
                "ok": True,
                "items": [
                    records.get(item_id, {"fissioned": False, "source_group_item_id": item_id})
                    for item_id in clean_ids
                ],
                "map": {str(item_id): records.get(item_id, {"fissioned": False, "source_group_item_id": item_id}) for item_id in clean_ids},
            }

    def save_batch_to_group(self, *, batch_id: int) -> dict[str, Any]:
        with Session(engine) as session:
            batch = session.get(EmailFissionBatchModel, int(batch_id))
            if not batch:
                raise ValueError("邮箱裂变批次不存在")
            metadata = batch.get_metadata()
            if metadata.get("saved_to_group_batch_id"):
                raise ValueError(f"当前裂变批次已保存到邮箱分组 #{metadata.get('saved_to_group_batch_id')}")
            aliases = session.exec(
                select(EmailFissionAliasModel)
                .where(EmailFissionAliasModel.batch_id == int(batch_id))
                .order_by(EmailFissionAliasModel.id)
            ).all()
            if not aliases:
                raise ValueError("当前裂变批次没有可保存的结果")

            source_text = "\n".join(alias.generated_email for alias in aliases)
            parent_group_batch_id = metadata.get("group_batch_id")
            parent_group_category = metadata.get("group_category") or batch.provider
            parent_group_label = _provider_label(str(parent_group_category or batch.provider))
            derived_label = (
                f"由邮箱分组批次 #{parent_group_batch_id} · {parent_group_label} 裂变而来"
                if parent_group_batch_id
                else f"由手动 {parent_group_label} 邮箱裂变而来"
            )
            provider = batch.provider
            source_count = batch.source_count
            alias_count = len(aliases)

        group_result = EmailGroupsService().create_derived_group(
            category=provider,
            source_text=source_text,
            metadata={
                "parent_group_batch_id": parent_group_batch_id,
                "parent_group_category": parent_group_category,
                "parent_group_label": parent_group_label,
                "parent_fission_batch_id": int(batch_id),
                "derived_label": derived_label,
                "source_alias_count": alias_count,
                "source_email_count": source_count,
            },
        )
        group_batch = group_result.get("batch") or {}

        with Session(engine) as session:
            batch = session.get(EmailFissionBatchModel, int(batch_id))
            if not batch:
                raise ValueError("邮箱裂变批次不存在")
            metadata = batch.get_metadata()
            metadata.update({
                "saved_to_group_batch_id": group_batch.get("id"),
                "saved_to_group_at": _iso(datetime.utcnow()),
                "saved_to_group_label": derived_label,
            })
            batch.set_metadata(metadata)
            session.add(batch)
            session.commit()
            session.refresh(batch)
            aliases = session.exec(
                select(EmailFissionAliasModel)
                .where(EmailFissionAliasModel.batch_id == int(batch_id))
                .order_by(EmailFissionAliasModel.id)
            ).all()
            return {
                "ok": True,
                "batch": _batch_public(batch, aliases),
                "group": group_batch,
                "created_count": group_result.get("created_count", 0),
                "updated_count": group_result.get("updated_count", 0),
                "message": derived_label,
            }

    def list_batches(self, *, limit: int = 20) -> dict[str, Any]:
        safe_limit = min(max(int(limit or 20), 1), 100)
        with Session(engine) as session:
            batches = session.exec(
                select(EmailFissionBatchModel)
                .order_by(desc(EmailFissionBatchModel.created_at))
                .limit(safe_limit)
            ).all()
            return {
                "ok": True,
                "items": [_batch_public(item) for item in batches],
            }

    def list_aliases(self, *, batch_id: int | None = None, limit: int = 500) -> dict[str, Any]:
        safe_limit = min(max(int(limit or 500), 1), 2000)
        with Session(engine) as session:
            statement = select(EmailFissionAliasModel)
            if batch_id:
                statement = statement.where(EmailFissionAliasModel.batch_id == int(batch_id))
            statement = statement.order_by(desc(EmailFissionAliasModel.created_at)).limit(safe_limit)
            aliases = session.exec(statement).all()
            return {
                "ok": True,
                "items": [_alias_public(item) for item in aliases],
            }

    def get_batch(self, *, batch_id: int) -> dict[str, Any]:
        with Session(engine) as session:
            batch = session.get(EmailFissionBatchModel, int(batch_id))
            if not batch:
                raise ValueError("邮箱裂变批次不存在")
            aliases = session.exec(
                select(EmailFissionAliasModel)
                .where(EmailFissionAliasModel.batch_id == int(batch_id))
                .order_by(EmailFissionAliasModel.id)
            ).all()
            return {
                "ok": True,
                "batch": _batch_public(batch, aliases),
            }

    def delete_batch(self, *, batch_id: int) -> dict[str, Any]:
        with Session(engine) as session:
            batch = session.get(EmailFissionBatchModel, int(batch_id))
            if not batch:
                raise ValueError("邮箱裂变批次不存在")
            aliases = session.exec(
                select(EmailFissionAliasModel).where(EmailFissionAliasModel.batch_id == int(batch_id))
            ).all()
            for alias in aliases:
                session.delete(alias)
            session.delete(batch)
            session.commit()
            return {"ok": True, "deleted": int(batch_id), "alias_count": len(aliases)}
