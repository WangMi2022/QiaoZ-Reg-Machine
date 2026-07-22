from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from application.mailbox_liveness import MailboxLivenessService


router = APIRouter(prefix="/mailbox-liveness", tags=["mailbox-liveness"])
service = MailboxLivenessService()




class MailboxPoolDeleteEntryRequest(BaseModel):
    email: str


class MailboxLivenessCheckRequest(BaseModel):
    provider_key: str = "local_ms_pool"
    source: str = "settings"
    text: str = ""
    limit: int = Field(default=100, ge=1, le=500)
    concurrency: int = Field(default=5, ge=1, le=20)
    read_messages: bool = True
    group_batch_id: int | None = None
    group_category: str = ""


@router.get("/pool-summary")
def get_pool_summary(provider_key: str = "local_ms_pool"):
    try:
        return service.pool_summary(provider_key=provider_key)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/check")
def check_mailbox_liveness(body: MailboxLivenessCheckRequest):
    try:
        return service.check(
            provider_key=body.provider_key,
            source=body.source,
            text=body.text,
            limit=body.limit,
            concurrency=body.concurrency,
            read_messages=body.read_messages,
            group_batch_id=body.group_batch_id,
            group_category=body.group_category,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/pool-entry")
@router.delete("/pool-entry")
def delete_pool_entry(body: MailboxPoolDeleteEntryRequest):
    try:
        return service.delete_pool_entry(email=body.email)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/pool")
@router.delete("/pool")
def clear_pool():
    try:
        return service.clear_pool()
    except ValueError as exc:
        raise HTTPException(400, str(exc))
