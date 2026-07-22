from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from application.email_fission import EmailFissionService, MAX_GMAIL_ALIAS_COUNT


router = APIRouter(prefix="/email-fission", tags=["email-fission"])
service = EmailFissionService()


class EmailFissionGenerateRequest(BaseModel):
    provider: str = "gmail"
    source_emails_text: str = ""
    count_per_email: int = Field(default=MAX_GMAIL_ALIAS_COUNT, ge=1, le=MAX_GMAIL_ALIAS_COUNT)
    unix_timestamp: int | None = Field(default=None, ge=1)
    group_batch_id: int | None = None
    group_category: str = ""
    group_item_ids: list[int] = Field(default_factory=list)


class EmailFissionSourceStatusRequest(BaseModel):
    item_ids: list[int] = Field(default_factory=list)


@router.post("/generate")
def generate_email_fission(body: EmailFissionGenerateRequest):
    try:
        return service.generate(
            provider=body.provider,
            source_emails_text=body.source_emails_text,
            count_per_email=body.count_per_email,
            unix_timestamp=body.unix_timestamp,
            group_batch_id=body.group_batch_id,
            group_category=body.group_category,
            group_item_ids=body.group_item_ids,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/source-status")
def get_email_fission_source_status(body: EmailFissionSourceStatusRequest):
    return service.source_status(item_ids=body.item_ids)


@router.post("/batches/{batch_id}/save-to-group")
def save_email_fission_batch_to_group(batch_id: int):
    try:
        return service.save_batch_to_group(batch_id=batch_id)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.get("/batches")
def list_email_fission_batches(limit: int = 20):
    return service.list_batches(limit=limit)


@router.get("/aliases")
def list_email_fission_aliases(batch_id: int | None = None, limit: int = 500):
    return service.list_aliases(batch_id=batch_id, limit=limit)


@router.get("/batches/{batch_id}")
def get_email_fission_batch(batch_id: int):
    try:
        return service.get_batch(batch_id=batch_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@router.delete("/batches/{batch_id}")
def delete_email_fission_batch(batch_id: int):
    try:
        return service.delete_batch(batch_id=batch_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))
