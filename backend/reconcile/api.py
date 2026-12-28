"""Re-read both original files for each operation. No stored statements or links."""

import hashlib
import json
from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, Response, UploadFile
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from backend.shared.spreadsheets import read_xlsx

from .examples import SAMPLES, template
from .rules import (
    KINDS,
    SIDE,
    VERSION,
    Decisions,
    Transaction,
    analyze,
    parse,
    proposals,
    verify,
)
from .workbook import workbook

router = APIRouter(prefix="/api/reconcile")
SIZE = 20 * 1024 * 1024
POST_LIMIT = 3 * SIZE + 65536


@dataclass
class Batch:
    sources: dict
    bank: list[Transaction]
    book: list[Transaction]
    days: int
    revision: str

    def result(self):
        return {
            "version": VERSION,
            "revision": self.revision,
            "days": self.days,
            "sources": self.sources,
            **analyze(self.bank, self.book, self.days),
        }


def download(content, name):
    return Response(
        content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="AuditLens-{name}.xlsx"'
        },
    )


@router.get("/info")
def info():
    return {
        "version": VERSION,
        "kinds": KINDS,
        "examples": [[x["title"], x["detail"]] for x in SAMPLES],
    }


@router.get("/template")
def get_template(side: str, example: int = 0):
    return download(template(side, example), "reconcile-" + side)


def source(side, upload, example):
    if upload is None:
        content = template(side, example)
        name = "模拟练习-" + SAMPLES[example]["title"] + "-" + SIDE[side] + ".xlsx"
    else:
        name = (upload.filename or "").replace("\\", "/").split("/")[-1]
        if not name.lower().endswith(".xlsx") or len(name) > 255:
            raise ValueError("请上传 XLSX 文件，文件名不超过 255 字")
        content = upload.file.read(SIZE + 1)
        if not content or len(content) > SIZE:
            raise ValueError("文件为空或超过 20 MB")
    try:
        sheet, headers, rows = read_xlsx(content, strict=True)
    except ValueError:
        raise
    # Malformed archives also surface exceptions from XML and Excel parsers.
    except Exception:  # noqa: BLE001
        raise ValueError("无法读取首表，请确认 XLSX 文件有效且未加密") from None
    return {
        "name": name,
        "sheet": sheet,
        "digest": hashlib.sha256(content).hexdigest(),
    }, parse(side, headers, rows)


def prepare(
    bank: UploadFile | None = None,
    book: UploadFile | None = None,
    example: int | None = Form(None),
    days: int = Form(3),
):
    if example is None:
        if bank is None or book is None:
            raise ValueError("请同时上传银行流水和账面收付两份表格")
    elif bank is not None or book is not None or not 0 <= example < len(SAMPLES):
        raise ValueError("请选择一组合成案例，不能混用上传文件")
    if not 0 <= days <= 31:
        raise ValueError("日期窗口须为 0 至 31 个自然日")
    sources, sides = {}, {}
    for key, file in (("bank", bank), ("book", book)):
        try:
            sources[key], sides[key] = source(key, file, example)
        except ValueError as exc:
            raise ValueError(f"{SIDE[key]} · {exc}") from None
    payload = json.dumps(
        [VERSION, days, sources["bank"]["digest"], sources["book"]["digest"]]
    ).encode()
    return Batch(
        sources, sides["bank"], sides["book"], days, hashlib.sha256(payload).hexdigest()
    )


@router.post("/check")
def check(batch: Annotated[Batch, Depends(prepare)]):
    return JSONResponse(batch.result())


def reviewed(
    batch: Annotated[Batch, Depends(prepare)],
    revision: str = Form(...),
    decisions: UploadFile | None = None,
):
    if revision != batch.revision:
        raise HTTPException(409, "资料或日期窗口已改变，请重新对账")
    raw = decisions.file.read(SIZE + 1) if decisions else b"{}"
    if len(raw) > SIZE:
        raise ValueError("复核记录超过 20 MB")
    try:
        data = Decisions.model_validate_json(raw)
    except ValidationError:
        raise ValueError("请核对配对和原行索引，复核依据须为 1 至 240 字") from None
    assigned = verify(batch.bank, batch.book, batch.days, data)
    return batch, data, assigned


@router.post("/combinations")
def combinations(
    review: Annotated[tuple, Depends(reviewed)], anchor: str = Form(..., max_length=10)
):
    batch, _, assigned = review
    return {
        "revision": batch.revision,
        **proposals(batch.bank, batch.book, batch.days, assigned, anchor),
    }


@router.post("/export")
def export(review: Annotated[tuple, Depends(reviewed)]):
    batch, data, assigned = review
    return download(workbook(batch.result(), data, assigned), "reconciliation")
