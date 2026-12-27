"""Stateless original workbook check and file-bound review working papers."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from .analysis import inspect
from .output import paper
from .reader import SIZE

router = APIRouter(prefix="/api/workbook")
REVIEW_SIZE = 4 * 1024 * 1024
POST_LIMIT = SIZE + REVIEW_SIZE + 65536


class Review(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    status: Literal["需补证", "已解释", "确认差异", "已复核"]
    note: str = Field(min_length=1, max_length=300)
    owner: str = Field(default="", max_length=40)


notes = TypeAdapter(dict[str, Review])


def evaluate(workbook: UploadFile):
    name = (workbook.filename or "").replace("\\", "/").split("/")[-1]
    if not name.lower().endswith(".xlsx") or len(name) > 255:
        raise ValueError("请选择文件名在 255 字以内的 XLSX 原表")
    return inspect(workbook.file.read(SIZE + 1), name)


@router.post("/check")
def check(result: Annotated[dict, Depends(evaluate)]):
    return result


@router.post("/export")
def export(
    result: Annotated[dict, Depends(evaluate)],
    revision: str = Form(...),
    reviews: UploadFile | None = None,
):
    if revision != result["revision"]:
        raise HTTPException(409, "原件或核查版本已变更，请重新核查")
    raw = reviews.file.read(REVIEW_SIZE + 1) if reviews else b"{}"
    if len(raw) > REVIEW_SIZE:
        raise ValueError("复核记录过大")
    try:
        decisions = notes.validate_json(raw)
    except ValidationError:
        raise ValueError("请核对状态、跟进人及 1–300 字的复核依据") from None
    if decisions.keys() - {item["id"] for item in result["items"]}:
        raise ValueError("复核记录与本次原件线索不一致")
    return Response(
        paper(result, decisions),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="AuditLens-workbook.xlsx"'
        },
    )
