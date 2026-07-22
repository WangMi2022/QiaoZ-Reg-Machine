from __future__ import annotations

import re
import socket
import time
import urllib.parse
import urllib.request
from datetime import datetime
from typing import Any

from sqlmodel import Session, desc, select

from core.db import EmailGroupBatchModel, EmailGroupItemModel, engine


EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", re.IGNORECASE)

CATEGORY_LABELS = {
    "third_party": "三方",
    "gmail": "Gmail",
    "hotline": "Hotline",
    "outlook": "Outlook",
    "icloud": "iCloud",
}

CATEGORY_ORDER = ["third_party", "gmail", "hotline", "outlook", "icloud"]

REGISTRATION_SUCCESS_STATUS = "registered_success"
REGISTRATION_SUCCESS_DERIVED_FROM = "registration_success"

KNOWN_MAIL_DOMAINS = {
    "gmail.com": "Google Mail",
    "googlemail.com": "Google Mail",
    "outlook.com": "Microsoft Outlook",
    "outlook.com.cn": "Microsoft Outlook",
    "hotmail.com": "Microsoft Hotmail",
    "hotmail.co.uk": "Microsoft Hotmail",
    "hotmail.fr": "Microsoft Hotmail",
    "live.com": "Microsoft Live Mail",
    "msn.com": "Microsoft Mail",
    "passport.com": "Microsoft Mail",
    "icloud.com": "Apple iCloud Mail",
    "me.com": "Apple iCloud Mail",
    "mac.com": "Apple iCloud Mail",
}


def _iso(value: datetime | None) -> str:
    return value.isoformat() if value else ""


def _utcnow() -> datetime:
    from datetime import timezone

    return datetime.now(timezone.utc)


def classify_email_domain(domain: str) -> str:
    normalized = str(domain or "").strip().lower()
    if normalized in {"gmail.com", "googlemail.com"}:
        return "gmail"
    if normalized in {"outlook.com", "outlook.com.cn"}:
        return "outlook"
    if normalized in {"icloud.com", "me.com", "mac.com"}:
        return "icloud"
    # 按用户写法保留 Hotline 类别；同时兼容常见 Hotmail 系邮箱域名。
    if normalized in {"hotmail.com", "hotmail.co.uk", "hotmail.fr", "live.com", "msn.com", "passport.com"}:
        return "hotline"
    if normalized.startswith("hotline."):
        return "hotline"
    return "third_party"


def extract_emails(text: str) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    seen: set[str] = set()
    for match in EMAIL_RE.finditer(str(text or "")):
        email = match.group(0).strip().lower()
        if email in seen:
            continue
        seen.add(email)
        domain = email.rsplit("@", 1)[-1]
        results.append({
            "email": email,
            "normalized_email": email,
            "domain": domain,
            "category": classify_email_domain(domain),
            "source_line": match.group(0),
        })
    return results


def _item_public(item: EmailGroupItemModel) -> dict[str, Any]:
    return {
        "id": item.id,
        "batch_id": item.batch_id,
        "email": item.email,
        "normalized_email": item.normalized_email,
        "domain": item.domain,
        "category": item.category,
        "category_label": CATEGORY_LABELS.get(item.category, item.category),
        "source_line": item.source_line,
        "liveness_status": item.liveness_status,
        "liveness_checked_at": _iso(item.liveness_checked_at),
        "liveness_latency_ms": item.liveness_latency_ms,
        "liveness_message": item.liveness_message,
        "metadata": item.get_metadata(),
        "created_at": _iso(item.created_at),
        "updated_at": _iso(item.updated_at),
    }


def _batch_public(batch: EmailGroupBatchModel, items: list[EmailGroupItemModel] | None = None) -> dict[str, Any]:
    payload = {
        "id": batch.id,
        "total_count": batch.total_count,
        "category_counts": batch.get_category_counts(),
        "source_text": batch.source_text,
        "status": batch.status,
        "metadata": batch.get_metadata(),
        "created_at": _iso(batch.created_at),
        "updated_at": _iso(batch.updated_at),
    }
    if items is not None:
        payload["items"] = [_item_public(item) for item in items]
    return payload


def _empty_counts() -> dict[str, int]:
    return {key: 0 for key in CATEGORY_ORDER}


def _reset_liveness(item: EmailGroupItemModel) -> None:
    item.liveness_status = "unknown"
    item.liveness_checked_at = None
    item.liveness_latency_ms = 0
    item.liveness_message = ""


def _recalculate_batch(
    session: Session,
    batch_id: int,
    *,
    delete_empty: bool = True,
) -> EmailGroupBatchModel | None:
    batch = session.get(EmailGroupBatchModel, int(batch_id))
    if not batch:
        return None
    items = session.exec(
        select(EmailGroupItemModel).where(EmailGroupItemModel.batch_id == int(batch_id))
    ).all()
    if not items and delete_empty:
        session.delete(batch)
        return None

    counts = _empty_counts()
    for item in items:
        counts[item.category] = counts.get(item.category, 0) + 1
    batch.total_count = len(items)
    batch.set_category_counts(counts)
    batch.updated_at = _utcnow()
    session.add(batch)
    return batch


def _items_for_batch(session: Session, batch_id: int) -> list[EmailGroupItemModel]:
    return session.exec(
        select(EmailGroupItemModel)
        .where(EmailGroupItemModel.batch_id == int(batch_id))
        .order_by(EmailGroupItemModel.category, EmailGroupItemModel.id)
    ).all()


def _normalize_email(value: str) -> str:
    text = str(value or "").strip().lower()
    match = EMAIL_RE.search(text)
    return (match.group(0) if match else text).strip().lower()


def _truthy_metadata(value: Any) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "on", "y", "是"}


def _is_registration_success_batch(batch: EmailGroupBatchModel) -> bool:
    metadata = batch.get_metadata()
    return (
        str(batch.status or "") == REGISTRATION_SUCCESS_STATUS
        or str(metadata.get("derived_from") or "") == REGISTRATION_SUCCESS_DERIVED_FROM
        or _truthy_metadata(metadata.get("registration_success_group"))
    )


def _registration_eligible(batch: EmailGroupBatchModel) -> bool:
    metadata = batch.get_metadata()
    if _is_registration_success_batch(batch):
        return False
    if _truthy_metadata(metadata.get("exclude_from_registration")):
        return False
    return True


def _source_line_for_email(source_text: str, normalized_email: str) -> str:
    target = _normalize_email(normalized_email)
    if not target:
        return ""
    for raw_line in str(source_text or "").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        for match in EMAIL_RE.finditer(line):
            if _normalize_email(match.group(0)) == target:
                return line
    return ""


class EmailGroupsService:
    def _save_parsed_batch(
        self,
        *,
        session: Session,
        source_text: str,
        parsed: list[dict[str, str]],
        status: str,
        metadata: dict[str, Any],
        forced_category: str | None = None,
    ) -> tuple[EmailGroupBatchModel, list[EmailGroupItemModel], int, int]:
        """保存邮箱批次，按 normalized_email 全局覆盖旧记录。

        同一个邮箱再次导入时不弹确认、不新增重复行，而是把旧记录移动到新批次并覆盖类别、
        来源行和测活状态；旧批次会自动重算，空批次自动删除。
        """
        batch = EmailGroupBatchModel(
            total_count=len(parsed),
            source_text=str(source_text or ""),
            status=status,
        )
        payload_metadata = {
            "category_labels": CATEGORY_LABELS,
            "category_order": CATEGORY_ORDER,
            **metadata,
        }
        batch.set_metadata(payload_metadata)
        batch.set_category_counts(_empty_counts())
        session.add(batch)
        session.flush()

        created = 0
        updated = 0
        affected_old_batches: set[int] = set()
        items: list[EmailGroupItemModel] = []
        now = _utcnow()

        for parsed_item in parsed:
            normalized_email = parsed_item["normalized_email"]
            category = forced_category or parsed_item["category"]
            existing_items = session.exec(
                select(EmailGroupItemModel)
                .where(EmailGroupItemModel.normalized_email == normalized_email)
                .order_by(desc(EmailGroupItemModel.updated_at), desc(EmailGroupItemModel.id))
            ).all()

            item = existing_items[0] if existing_items else None
            if item:
                updated += 1
                if item.batch_id != int(batch.id or 0):
                    affected_old_batches.add(int(item.batch_id))
            else:
                created += 1
                item = EmailGroupItemModel(
                    batch_id=int(batch.id or 0),
                    email=parsed_item["email"],
                    normalized_email=normalized_email,
                    domain=parsed_item["domain"],
                    category=category,
                    source_line=parsed_item["source_line"],
                )

            # 清理历史重复行，保留最新一条并覆盖。
            for duplicate in existing_items[1:]:
                affected_old_batches.add(int(duplicate.batch_id))
                session.delete(duplicate)

            item.batch_id = int(batch.id or 0)
            item.email = parsed_item["email"]
            item.normalized_email = normalized_email
            item.domain = parsed_item["domain"]
            item.category = category
            item.source_line = parsed_item["source_line"]
            item.updated_at = now
            _reset_liveness(item)
            session.add(item)
            items.append(item)

        session.flush()
        for old_batch_id in sorted(affected_old_batches):
            if old_batch_id != int(batch.id or 0):
                _recalculate_batch(session, old_batch_id, delete_empty=True)
        _recalculate_batch(session, int(batch.id or 0), delete_empty=False)

        batch_metadata = batch.get_metadata()
        batch_metadata.update({
            "created_count": created,
            "updated_count": updated,
            "overwrite_mode": "normalized_email",
        })
        batch.set_metadata(batch_metadata)
        session.add(batch)
        session.flush()
        return batch, items, created, updated

    def classify(self, *, source_text: str) -> dict[str, Any]:
        parsed = extract_emails(source_text)
        if not parsed:
            raise ValueError("未解析到有效邮箱")

        with Session(engine) as session:
            batch, items, created, updated = self._save_parsed_batch(
                session=session,
                source_text=source_text,
                parsed=parsed,
                status="grouped",
                metadata={"import_mode": "auto_classify"},
            )
            session.commit()
            session.refresh(batch)
            for item in items:
                session.refresh(item)

            return {
                "ok": True,
                "created_count": created,
                "updated_count": updated,
                "categories": self.categories(),
                "batch": _batch_public(batch, _items_for_batch(session, int(batch.id or 0))),
            }

    def import_category(self, *, category: str, source_text: str) -> dict[str, Any]:
        normalized_category = str(category or "").strip()
        if normalized_category not in CATEGORY_ORDER:
            raise ValueError("邮箱类别不存在")
        parsed = extract_emails(source_text)
        if not parsed:
            raise ValueError("未解析到有效邮箱")

        with Session(engine) as session:
            batch, items, created, updated = self._save_parsed_batch(
                session=session,
                source_text=source_text,
                parsed=parsed,
                status="grouped",
                metadata={
                    "import_mode": "manual_category",
                    "manual_category": normalized_category,
                },
                forced_category=normalized_category,
            )
            session.commit()
            session.refresh(batch)
            for item in items:
                session.refresh(item)
            return {
                "ok": True,
                "created_count": created,
                "updated_count": updated,
                "categories": self.categories(),
                "batch": _batch_public(batch, _items_for_batch(session, int(batch.id or 0))),
            }

    def create_derived_group(
        self,
        *,
        category: str,
        source_text: str,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        normalized_category = str(category or "").strip()
        if normalized_category not in CATEGORY_ORDER:
            raise ValueError("邮箱类别不存在")
        parsed = extract_emails(source_text)
        if not parsed:
            raise ValueError("未解析到有效邮箱")

        with Session(engine) as session:
            batch, items, created, updated = self._save_parsed_batch(
                session=session,
                source_text=source_text,
                parsed=parsed,
                status="grouped",
                metadata={
                    "import_mode": "email_fission_result",
                    "derived_from": "email_fission",
                    **(metadata or {}),
                },
                forced_category=normalized_category,
            )
            session.commit()
            session.refresh(batch)
            for item in items:
                session.refresh(item)
            return {
                "ok": True,
                "created_count": created,
                "updated_count": updated,
                "categories": self.categories(),
                "batch": _batch_public(batch, _items_for_batch(session, int(batch.id or 0))),
            }

    def move_registered_success(
        self,
        *,
        source_batch_id: int | None,
        email: str,
        category: str = "",
        account_id: int | None = None,
        platform: str = "",
        task_id: str = "",
    ) -> dict[str, Any]:
        """注册成功后，把邮箱从原分组移动到“注册成功集合”。

        这个方法只移动邮箱分组里的明细行，不删除母组；母组保留为历史容器，
        但其 total/category_counts 会被扣减，因此后续注册不会再从母组取到该邮箱。
        """
        try:
            batch_id = int(source_batch_id or 0)
        except Exception:
            batch_id = 0
        normalized_email = _normalize_email(email)
        normalized_category = str(category or "").strip()
        if batch_id <= 0 or not normalized_email:
            return {"ok": False, "skipped": True, "reason": "missing_source"}

        with Session(engine) as session:
            source_batch = session.get(EmailGroupBatchModel, batch_id)
            if not source_batch:
                return {"ok": False, "skipped": True, "reason": "source_batch_not_found"}
            if _is_registration_success_batch(source_batch):
                return {"ok": False, "skipped": True, "reason": "source_is_success_group"}

            statement = (
                select(EmailGroupItemModel)
                .where(EmailGroupItemModel.batch_id == batch_id)
                .where(EmailGroupItemModel.normalized_email == normalized_email)
                .order_by(desc(EmailGroupItemModel.updated_at), desc(EmailGroupItemModel.id))
            )
            if normalized_category:
                statement = statement.where(EmailGroupItemModel.category == normalized_category)
            item = session.exec(statement).first()
            if not item and normalized_category:
                item = session.exec(
                    select(EmailGroupItemModel)
                    .where(EmailGroupItemModel.batch_id == batch_id)
                    .where(EmailGroupItemModel.normalized_email == normalized_email)
                    .order_by(desc(EmailGroupItemModel.updated_at), desc(EmailGroupItemModel.id))
                ).first()

            success_batch = self._find_registration_success_batch(session, parent_batch_id=batch_id)
            if not item:
                if success_batch:
                    existing_success_item = session.exec(
                        select(EmailGroupItemModel)
                        .where(EmailGroupItemModel.batch_id == int(success_batch.id or 0))
                        .where(EmailGroupItemModel.normalized_email == normalized_email)
                    ).first()
                    if existing_success_item:
                        return {
                            "ok": True,
                            "skipped": True,
                            "reason": "already_moved",
                            "batch": _batch_public(success_batch, _items_for_batch(session, int(success_batch.id or 0))),
                            "item": _item_public(existing_success_item),
                        }
                return {"ok": False, "skipped": True, "reason": "item_not_found"}

            if success_batch is None:
                success_batch = self._create_registration_success_batch(
                    session,
                    parent_batch=source_batch,
                    category=item.category,
                )

            now = _utcnow()
            original_batch_id = int(item.batch_id)
            raw_source_line = _source_line_for_email(source_batch.source_text, normalized_email)
            if raw_source_line:
                item.source_line = raw_source_line
            item.batch_id = int(success_batch.id or 0)
            item.updated_at = now
            metadata = item.get_metadata()
            metadata.update({
                "registered_success": True,
                "registered_success_at": _iso(now),
                "moved_from_batch_id": original_batch_id,
                "moved_to_batch_id": int(success_batch.id or 0),
                "account_id": int(account_id or 0),
                "account_email": normalized_email,
                "platform": str(platform or ""),
                "task_id": str(task_id or ""),
            })
            item.set_metadata(metadata)
            session.add(item)
            session.flush()

            _recalculate_batch(session, original_batch_id, delete_empty=False)
            _recalculate_batch(session, int(success_batch.id or 0), delete_empty=False)
            self._refresh_batch_source_text(session, int(success_batch.id or 0))

            success_metadata = success_batch.get_metadata()
            success_metadata.update({
                "last_moved_email": normalized_email,
                "last_moved_at": _iso(now),
                "last_account_id": int(account_id or 0),
                "last_platform": str(platform or ""),
                "exclude_from_registration": True,
                "registration_success_group": True,
            })
            success_batch.set_metadata(success_metadata)
            success_batch.updated_at = now
            session.add(success_batch)
            session.commit()
            session.refresh(success_batch)
            session.refresh(item)
            source_batch = session.get(EmailGroupBatchModel, original_batch_id)
            return {
                "ok": True,
                "moved": True,
                "email": normalized_email,
                "from_batch_id": original_batch_id,
                "to_batch_id": int(success_batch.id or 0),
                "batch": _batch_public(success_batch, _items_for_batch(session, int(success_batch.id or 0))),
                "source_batch": _batch_public(source_batch) if source_batch else None,
                "item": _item_public(item),
            }

    def _find_registration_success_batch(
        self,
        session: Session,
        *,
        parent_batch_id: int,
    ) -> EmailGroupBatchModel | None:
        batches = session.exec(
            select(EmailGroupBatchModel)
            .order_by(desc(EmailGroupBatchModel.created_at))
        ).all()
        for batch in batches:
            metadata = batch.get_metadata()
            try:
                parent_id = int(metadata.get("parent_group_batch_id") or 0)
            except Exception:
                parent_id = 0
            if parent_id != int(parent_batch_id):
                continue
            if _is_registration_success_batch(batch):
                return batch
        return None

    def _create_registration_success_batch(
        self,
        session: Session,
        *,
        parent_batch: EmailGroupBatchModel,
        category: str,
    ) -> EmailGroupBatchModel:
        parent_id = int(parent_batch.id or 0)
        parent_category = str(category or "").strip()
        parent_label = CATEGORY_LABELS.get(parent_category, parent_category or "邮箱")
        batch = EmailGroupBatchModel(
            total_count=0,
            source_text="",
            status=REGISTRATION_SUCCESS_STATUS,
        )
        batch.set_category_counts(_empty_counts())
        batch.set_metadata({
            "category_labels": CATEGORY_LABELS,
            "category_order": CATEGORY_ORDER,
            "import_mode": REGISTRATION_SUCCESS_STATUS,
            "derived_from": REGISTRATION_SUCCESS_DERIVED_FROM,
            "derived_label": f"注册成功邮箱（由邮箱分组批次 #{parent_id} 移入）",
            "parent_group_batch_id": parent_id,
            "parent_group_category": parent_category,
            "parent_group_label": parent_label,
            "registration_success_group": True,
            "exclude_from_registration": True,
        })
        session.add(batch)
        session.flush()
        return batch

    def _refresh_batch_source_text(self, session: Session, batch_id: int) -> None:
        batch = session.get(EmailGroupBatchModel, int(batch_id))
        if not batch:
            return
        items = _items_for_batch(session, int(batch_id))
        batch.source_text = "\n".join(
            str(item.source_line or item.email or "").strip()
            for item in items
            if str(item.source_line or item.email or "").strip()
        )
        batch.updated_at = _utcnow()
        session.add(batch)

    def categories(self) -> list[dict[str, str]]:
        return [
            {"key": key, "label": CATEGORY_LABELS[key]}
            for key in CATEGORY_ORDER
        ]

    def list_batches(self, *, limit: int = 20) -> dict[str, Any]:
        safe_limit = min(max(int(limit or 20), 1), 100)
        with Session(engine) as session:
            batches = session.exec(
                select(EmailGroupBatchModel)
                .order_by(desc(EmailGroupBatchModel.created_at))
                .limit(safe_limit)
            ).all()
            return {
                "ok": True,
                "categories": self.categories(),
                "items": [_batch_public(batch) for batch in batches],
            }

    def list_liveness_groups(self, *, limit: int = 100) -> dict[str, Any]:
        safe_limit = min(max(int(limit or 100), 1), 200)
        with Session(engine) as session:
            batches = session.exec(
                select(EmailGroupBatchModel)
                .order_by(desc(EmailGroupBatchModel.created_at))
                .limit(safe_limit)
            ).all()
            groups: list[dict[str, Any]] = []
            for batch in batches:
                counts = batch.get_category_counts()
                metadata = batch.get_metadata()
                registration_eligible = _registration_eligible(batch)
                for category in CATEGORY_ORDER:
                    count = int(counts.get(category) or 0)
                    if count <= 0:
                        continue
                    groups.append({
                        "key": f"{batch.id}:{category}",
                        "batch_id": batch.id,
                        "category": category,
                        "category_label": CATEGORY_LABELS.get(category, category),
                        "count": count,
                        "batch_total": batch.total_count,
                        "batch_status": batch.status,
                        "batch_metadata": metadata,
                        "registration_eligible": registration_eligible,
                        "created_at": _iso(batch.created_at),
                        "updated_at": _iso(batch.updated_at),
                    })
            return {
                "ok": True,
                "categories": self.categories(),
                "items": groups,
                "batches": [_batch_public(batch) for batch in batches],
            }

    def get_batch(self, *, batch_id: int) -> dict[str, Any]:
        with Session(engine) as session:
            batch = session.get(EmailGroupBatchModel, int(batch_id))
            if not batch:
                raise ValueError("邮箱分组批次不存在")
            items = session.exec(
                select(EmailGroupItemModel)
                .where(EmailGroupItemModel.batch_id == int(batch_id))
                .order_by(EmailGroupItemModel.category, EmailGroupItemModel.id)
            ).all()
            return {
                "ok": True,
                "categories": self.categories(),
                "batch": _batch_public(batch, items),
            }

    def list_items(
        self,
        *,
        batch_id: int | None = None,
        category: str = "",
        limit: int = 1000,
    ) -> dict[str, Any]:
        safe_limit = min(max(int(limit or 1000), 1), 5000)
        with Session(engine) as session:
            statement = select(EmailGroupItemModel)
            if batch_id:
                statement = statement.where(EmailGroupItemModel.batch_id == int(batch_id))
            if category:
                statement = statement.where(EmailGroupItemModel.category == str(category))
            statement = statement.order_by(desc(EmailGroupItemModel.created_at)).limit(safe_limit)
            items = session.exec(statement).all()
            return {
                "ok": True,
                "categories": self.categories(),
                "items": [_item_public(item) for item in items],
            }

    def delete_batch(self, *, batch_id: int) -> dict[str, Any]:
        with Session(engine) as session:
            batch = session.get(EmailGroupBatchModel, int(batch_id))
            if not batch:
                raise ValueError("邮箱分组批次不存在")
            items = session.exec(
                select(EmailGroupItemModel).where(EmailGroupItemModel.batch_id == int(batch_id))
            ).all()
            for item in items:
                session.delete(item)
            session.delete(batch)
            session.commit()
            return {"ok": True, "deleted": int(batch_id), "item_count": len(items)}

    def delete_item(self, *, item_id: int) -> dict[str, Any]:
        with Session(engine) as session:
            item = session.get(EmailGroupItemModel, int(item_id))
            if not item:
                raise ValueError("邮箱分组明细不存在")
            batch_id = int(item.batch_id)
            email = item.email
            session.delete(item)
            session.flush()
            batch = _recalculate_batch(session, batch_id, delete_empty=True)
            batch_payload = None
            if batch:
                batch_payload = _batch_public(batch, _items_for_batch(session, batch_id))
            session.commit()
            return {
                "ok": True,
                "deleted": int(item_id),
                "email": email,
                "batch_id": batch_id,
                "batch": batch_payload,
            }

    def check_liveness(
        self,
        *,
        category: str,
        batch_id: int | None = None,
        limit: int = 500,
    ) -> dict[str, Any]:
        normalized_category = str(category or "").strip()
        if normalized_category not in CATEGORY_ORDER:
            raise ValueError("邮箱类别不存在")
        safe_limit = min(max(int(limit or 500), 1), 2000)
        with Session(engine) as session:
            statement = select(EmailGroupItemModel).where(EmailGroupItemModel.category == normalized_category)
            if batch_id:
                statement = statement.where(EmailGroupItemModel.batch_id == int(batch_id))
            statement = statement.order_by(EmailGroupItemModel.id).limit(safe_limit)
            items = session.exec(statement).all()
            if not items:
                raise ValueError("该类别暂无可测活邮箱")

            checked: list[EmailGroupItemModel] = []
            domain_cache: dict[str, dict[str, Any]] = {}
            for item in items:
                normalized_domain = str(item.domain or "").strip().lower()
                result = domain_cache.get(normalized_domain)
                if result is None:
                    result = self._check_one(item.email, normalized_domain)
                    domain_cache[normalized_domain] = result
                item.liveness_status = result["status"]
                item.liveness_message = result["message"]
                item.liveness_latency_ms = result["latency_ms"]
                item.liveness_checked_at = _utcnow()
                item.updated_at = _utcnow()
                session.add(item)
                checked.append(item)
            session.commit()
            for item in checked:
                session.refresh(item)
            batch_payload = None
            if batch_id:
                batch = session.get(EmailGroupBatchModel, int(batch_id))
                if batch:
                    batch_items = session.exec(
                        select(EmailGroupItemModel)
                        .where(EmailGroupItemModel.batch_id == int(batch_id))
                        .order_by(EmailGroupItemModel.category, EmailGroupItemModel.id)
                    ).all()
                    batch_payload = _batch_public(batch, batch_items)

            alive = sum(1 for item in checked if item.liveness_status == "alive")
            dead = sum(1 for item in checked if item.liveness_status == "dead")
            unknown = len(checked) - alive - dead
            payload = {
                "ok": True,
                "category": normalized_category,
                "category_label": CATEGORY_LABELS.get(normalized_category, normalized_category),
                "checked": len(checked),
                "alive": alive,
                "dead": dead,
                "unknown": unknown,
                "items": [_item_public(item) for item in checked],
            }
            if batch_payload is not None:
                payload["batch"] = batch_payload
            return payload

    def _check_one(self, email: str, domain: str) -> dict[str, Any]:
        started = time.perf_counter()
        normalized_domain = str(domain or "").strip().lower()
        if not normalized_domain or "." not in normalized_domain:
            return {
                "status": "dead",
                "message": f"邮箱域名无效: {email}",
                "latency_ms": int((time.perf_counter() - started) * 1000),
            }
        known_provider = KNOWN_MAIL_DOMAINS.get(normalized_domain)
        if known_provider:
            return {
                "status": "alive",
                "message": f"内置已知邮箱服务域名: {known_provider}",
                "latency_ms": int((time.perf_counter() - started) * 1000),
            }
        mx_error = ""
        try:
            mx_records = _query_mx_records(normalized_domain)
            if mx_records:
                return {
                    "status": "alive",
                    "message": f"MX 解析正常: {', '.join(mx_records[:3])}",
                    "latency_ms": int((time.perf_counter() - started) * 1000),
                }
        except Exception as exc:
            mx_error = str(exc)[:180]

        try:
            socket.getaddrinfo(normalized_domain, 443)
            return {
                "status": "unknown",
                "message": "未查询到 MX，但域名可解析" if not mx_error else f"MX 查询失败，但域名可解析: {mx_error}",
                "latency_ms": int((time.perf_counter() - started) * 1000),
            }
        except Exception as exc:
            return {
                "status": "dead",
                "message": (str(exc)[:300] or f"域名不可解析: {normalized_domain}"),
                "latency_ms": int((time.perf_counter() - started) * 1000),
            }


def _query_mx_records(domain: str) -> list[str]:
    query = urllib.parse.urlencode({"name": domain, "type": "MX"})
    request = urllib.request.Request(
        f"https://dns.google/resolve?{query}",
        headers={"Accept": "application/dns-json"},
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        import json

        data = json.loads(response.read().decode("utf-8", errors="replace"))
    answers = data.get("Answer") or []
    records: list[str] = []
    for answer in answers:
        text = str(answer.get("data") or "").strip().rstrip(".")
        if not text:
            continue
        parts = text.split()
        records.append(parts[-1].rstrip("."))
    return records
