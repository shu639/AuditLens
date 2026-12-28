"""Read a single workbook per request. The server retains no journal session."""

import hashlib
import json
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from backend.shared.spreadsheets import read_xlsx

from .rules import RULES, VERSION, amount, analyze
from .trace import references, replay
from .workbook import HEADERS, SAMPLES, template, workbook

router = APIRouter(prefix="/api/journal")
SIZE = 20 * 1024 * 1024
REVIEW_SIZE = 8 * 1024 * 1024
POST_LIMIT = SIZE + REVIEW_SIZE + 65536


class Review(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    status: Literal["已解释", "需补证", "确认差异"]
    note: str = Field(min_length=1, max_length=300)


review_map = TypeAdapter(dict[str, Review])


def download(content, filename):
    return Response(
        content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}.xlsx"'},
    )


@router.get("/info")
def info():
    return {"version": VERSION, "rules": RULES, "headers": HEADERS, "samples": SAMPLES}


@router.get("/template")
def sample(example: int = 0):
    return download(template(example), "AuditLens-journal-example")


def evaluate(
    ledger: UploadFile | None = None,
    example: int | None = Form(None),
    threshold: str = Form(""),
    sourceRows: str = Form(""),
    sourceDebit: str = Form(""),
    sourceCredit: str = Form(""),
):
    if (ledger is None) == (example is None):
        raise ValueError("请上传一份序时账，或选择一份模拟资料")
    if ledger is not None:
        name = (ledger.filename or "").replace("\\", "/").split("/")[-1]
        if not name.lower().endswith(".xlsx"):
            raise ValueError("请上传 XLSX 格式的序时账")
        data = ledger.file.read(SIZE + 1)
        if len(data) > SIZE:
            raise ValueError("序时账不得超过 20 MB")
    else:
        data = template(example)
        name = "模拟练习-" + SAMPLES[example][0] + ".xlsx"

    limit = amount(threshold, "大额门槛") if threshold.strip() else None
    if limit is not None and limit <= 0:
        raise ValueError("大额门槛须大于零，留空可停用")
    controls = {}
    if sourceRows.strip():
        if (
            not sourceRows.strip().isascii()
            or not sourceRows.strip().isdigit()
            or len(sourceRows.strip()) > 9
        ):
            raise ValueError("源账分录行数须为九位以内非负整数")
        controls["rows"] = int(sourceRows)
    for key, value in (("debit", sourceDebit), ("credit", sourceCredit)):
        if value.strip():
            controls[key] = amount(value, "源账金额")

    try:
        sheet, headers, rows = read_xlsx(data, strict=True)
    except ValueError:
        raise
    # Some workbook parsers surface library-specific errors for malformed files.
    except Exception:  # noqa: BLE001
        raise ValueError("无法读取首表，请核对 XLSX 是否有效且未加密") from None
    result = analyze(headers, rows, limit)
    for voucher in result["entries"]:
        voucher["citationRefs"] = references(voucher)
    digest = hashlib.sha256(data).hexdigest()
    fingerprint = json.dumps(
        [VERSION, digest, limit, controls], sort_keys=True
    ).encode()
    return dict(
        result,
        name=name,
        sheet=sheet,
        controls=controls,
        digest=digest,
        revision=hashlib.sha256(fingerprint).hexdigest(),
        version=VERSION,
    )


@router.post("/check")
def check(result: Annotated[dict, Depends(evaluate)]):
    return result


@router.post("/export")
def export(
    result: Annotated[dict, Depends(evaluate)],
    revision: str = Form(...),
    reviews: UploadFile | None = None,
    collaboration: UploadFile | None = None,
):
    if revision != result["revision"]:
        raise HTTPException(409, "文件或核查参数已变更，请重新核查后导出")
    data = reviews.file.read(REVIEW_SIZE + 1) if reviews else b"{}"
    if len(data) > REVIEW_SIZE:
        raise ValueError("复核记录超过导出限制")
    try:
        decisions = review_map.validate_json(data)
    except ValidationError:
        raise ValueError("请核对复核状态并填写 1–300 字的复核依据") from None
    if decisions.keys() - {v["id"] for v in result["entries"]}:
        raise ValueError("复核记录与当前凭证不匹配")
    mapping = None
    if collaboration is not None:
        remaining = REVIEW_SIZE - len(data)
        extra = collaboration.file.read(remaining + 1)
        if len(extra) > remaining:
            raise ValueError("复核与补证记录超过导出限制")
        mapping = replay(result, extra)
    return download(workbook(result, decisions, mapping), "AuditLens-journal")
