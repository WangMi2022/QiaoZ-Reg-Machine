from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from application.email_groups import EmailGroupsService


router = APIRouter(prefix="/email-groups", tags=["email-groups"])
service = EmailGroupsService()


class EmailGroupsClassifyRequest(BaseModel):
    source_text: str = ""


class EmailGroupsImportCategoryRequest(BaseModel):
    category: str
    source_text: str = ""


class EmailGroupsLivenessRequest(BaseModel):
    category: str
    batch_id: int | None = None
    limit: int = 500


@router.get("/categories")
def get_email_group_categories():
    return {"ok": True, "items": service.categories()}


@router.post("/classify")
def classify_email_groups(body: EmailGroupsClassifyRequest):
    try:
        return service.classify(source_text=body.source_text)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/import-category")
def import_email_group_category(body: EmailGroupsImportCategoryRequest):
    try:
        return service.import_category(category=body.category, source_text=body.source_text)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/liveness")
def check_email_group_liveness(body: EmailGroupsLivenessRequest):
    try:
        return service.check_liveness(
            category=body.category,
            batch_id=body.batch_id,
            limit=body.limit,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.get("/batches")
def list_email_group_batches(limit: int = 20):
    return service.list_batches(limit=limit)


@router.get("/liveness-groups")
def list_email_group_liveness_groups(limit: int = 100):
    return service.list_liveness_groups(limit=limit)


@router.get("/items")
def list_email_group_items(batch_id: int | None = None, category: str = "", limit: int = 1000):
    return service.list_items(batch_id=batch_id, category=category, limit=limit)


@router.get("/batches/{batch_id}")
def get_email_group_batch(batch_id: int):
    try:
        return service.get_batch(batch_id=batch_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@router.delete("/batches/{batch_id}")
def delete_email_group_batch(batch_id: int):
    try:
        return service.delete_batch(batch_id=batch_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@router.delete("/items/{item_id}")
def delete_email_group_item(item_id: int):
    try:
        return service.delete_item(item_id=item_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))
