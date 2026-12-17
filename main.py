import os, time, secrets, asyncio, threading
from contextlib import asynccontextmanager
from collections import defaultdict
from pathlib import Path
import json
from fastapi import FastAPI, Request, UploadFile, Response, HTTPException
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, Field
from audit import Plan, run, fields
from documents import sample, read_pdf, read_xlsx, draft, preview
from report import workbook
import carbon

cases = {}
limits = defaultdict(int)
guard = threading.RLock()
pdf_lock = threading.Lock()
slots = asyncio.Semaphore(3)
SIZE = 20 * 1024 * 1024


def clean():
    carbon.purge()
    with guard:
        for k in list(cases):
            if cases[k]["expires"] <= time.time():
                cases.pop(k)
        for k in list(limits):
            if k[1] != int(time.time() / 60):
                limits.pop(k)


@asynccontextmanager
async def lifespan(app):
    async def sweep():
        while True:
            clean()
            await asyncio.sleep(15)

    t = asyncio.create_task(sweep())
    yield
    t.cancel()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(carbon.router)
pdf_lock = carbon.lock


@app.middleware("http")
async def protect(req, call_next):
    if not req.url.path.startswith("/api/"):
        return await call_next(req)
    if req.method != "GET" and req.headers.get("x-audit") != "1":
        return Response(status_code=403)
    if req.method == "POST":
        length = req.headers.get("content-length", "")
        if not length.isdigit() or int(length) > (
            83 * 1024 * 1024
            if req.url.path
            in ("/api/carbon/upload", "/api/carbon/restore", "/api/carbon/recheck")
            else 2 * SIZE + 4096
            if req.url.path == "/api/upload"
            else 2 * 1024 * 1024
        ):
            return JSONResponse({"detail": "请求过大或缺少长度"}, 413)
    key = (req.client.host, int(time.time() / 60))
    limits[key] += 1
    if limits[key] > 100:
        return JSONResponse({"detail": "访问过于频繁，请稍后重试"}, 429)
    async with slots:
        res = await call_next(req)
    res.headers["Cache-Control"] = "no-store"
    res.headers["X-Content-Type-Options"] = "nosniff"
    return res


@app.exception_handler(RequestValidationError)
async def invalid(req, e):
    return JSONResponse({"detail": "请检查必填字段、日期、金额和付款阶段"}, 422)


@app.exception_handler(ValueError)
async def invalid_value(req, e):
    return JSONResponse({"detail": str(e)[:160]}, 422)


def case(req):
    c = cases.get(req.cookies.get("audit"))
    if not c or c["expires"] <= time.time():
        raise HTTPException(404, "会话已过期，请重新上传")
    if req.method == "POST" and req.headers.get("x-case") != c["id"]:
        raise HTTPException(409, "当前案例已更换，请重新打开")
    return c


def setup(req, res, a, b, name, file, demo=None):
    if len(a) > SIZE or len(b) > SIZE:
        raise ValueError("每个文件不得超过 20 MB")
    try:
        with pdf_lock:
            chunks = read_pdf(a)
        sheet, headers, table = read_xlsx(b)
        initial = draft(chunks, headers, demo)
        parts = preview(chunks)
    except ValueError:
        raise
    except Exception:
        raise ValueError("解析失败，请确认 PDF 和 XLSX 文件有效且未加密")
    key = secrets.token_urlsafe(32)
    c = dict(
        id=secrets.token_hex(10),
        expires=time.time() + 7200,
        name=name,
        file=file,
        sheet=sheet,
        headers=headers,
        chunks=chunks,
        initial=initial,
        parts=parts,
        labels={k: v.split("|")[0] for k, v in fields.items()},
        cloud=all(os.getenv(k) for k in ["MODEL_URL", "MODEL_KEY", "MODEL_NAME"]),
    )
    with guard:
        cases.pop(req.cookies.get("audit"), None)
        if len(cases) >= int(os.getenv("MAX_CASES", "12")):
            raise HTTPException(503, "服务器当前繁忙，请稍后再试")
        cases[key] = dict(**c, pdf=a, table=table, changes=[])
    res.set_cookie(
        "audit",
        key,
        httponly=True,
        samesite="strict",
        secure=req.url.scheme == "https",
        max_age=7200,
    )
    return c


@app.get("/api/info")
def info():
    return (
        json.loads(Path("metrics.json").read_text(encoding="utf8"))
        if Path("metrics.json").exists()
        else {}
    )


@app.post("/api/sample/{n}")
def example(n: int, req: Request, res: Response):
    if n not in range(3):
        raise ValueError("案例不存在")
    with pdf_lock:
        a, b = sample(n)
    return setup(
        req,
        res,
        a,
        b,
        ["智能设备", "办公家具", "检测仪器"][n] + "采购合同.pdf",
        "付款明细.xlsx",
        n,
    )


@app.get("/api/template")
def template():
    with pdf_lock:
        return excel(sample(0)[1], "payments")


@app.post("/api/upload")
def upload(req: Request, res: Response, contract: UploadFile, ledger: UploadFile):
    if not contract.filename.lower().endswith(
        ".pdf"
    ) or not ledger.filename.lower().endswith(".xlsx"):
        raise ValueError("仅支持 PDF 与 XLSX 文件")
    return setup(
        req,
        res,
        contract.file.read(SIZE + 1),
        ledger.file.read(SIZE + 1),
        contract.filename,
        ledger.filename,
    )


@app.get("/api/pdf")
def original(req: Request, id: str):
    c = case(req)
    if id != c["id"]:
        raise HTTPException(404)
    return Response(
        c["pdf"],
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=contract.pdf"},
    )


@app.delete("/api/current")
def delete(req: Request, res: Response):
    cases.pop(req.cookies.get("audit"), None)
    res.delete_cookie("audit")
    return {"deleted": True}


@app.post("/api/extract")
def extract(req: Request, body: dict):
    c = case(req)
    if not c["cloud"] or body.get("confirmed") != True:
        raise ValueError("请确认发送内容并配置模型")
    from agent import graph

    allowed = {x["index"]: x["text"] for x in c["parts"]}
    parts = []
    for x in body.get("parts", [])[:12]:
        if x["index"] not in allowed:
            raise ValueError("片段无效")
        # Only deletion or masking allowed. Never append other material.
        chars = iter(allowed[x["index"]])
        if (
            any(ch not in chars for ch in x["text"] if ch != "█")
            or len(x["text"]) > 600
        ):
            raise ValueError("仅允许删减或使用 █ 遮挡文字")
        if x["text"].strip():
            parts.append({"index": x["index"], "text": x["text"]})
    if not parts:
        raise ValueError("没有可发送的内容")
    state = graph.invoke({"parts": parts})
    if not state["valid"]:
        raise ValueError("模型不可用或引文核对失败，请手动确认阶段")
    return state["answer"]


@app.post("/api/check")
def check(req: Request, p: Plan):
    c = case(req)
    r = run(c["table"], p, c["chunks"])
    rev = secrets.token_hex(8)
    with guard:
        prev = c.get("plan")
        before = prev.model_dump() if prev else c["initial"]
        labels = {
            "number": "合同编号",
            "seller": "收款方",
            "total": "总额",
            "mapping": "字段映射",
            "assignments": "流水分配",
            "stages": "付款计划",
            "cutoff": "截止日",
            "preparer": "编制人",
            "reviewer": "复核人",
        }

        if not prev:
            try:
                before = Plan.model_validate(before).model_dump()
            except ValueError:
                pass
        for k, v in p.model_dump().items():
            if k == "stages":
                old = before.get(k, [])
                names = {
                    "name": "名称",
                    "cap": "上限",
                    "pct": "比例",
                    "condition": "条件",
                    "source": "来源",
                    "earliest": "最早付款日",
                    "evidence": "引文索引",
                    "retention": "质保金",
                }
                for i, s in enumerate(v):
                    prior = old[i] if i < len(old) else {}
                    for key, val in s.items():
                        if prior.get(key) != val:
                            c["changes"].append(
                                f"阶段 {i + 1} {names[key]} · {prior.get(key) or '空'} → {val}"
                            )
                if len(old) > len(v):
                    c["changes"].append(f"付款阶段数 {len(old)} → {len(v)}")
            elif before.get(k) != v:
                c["changes"].append(
                    f"{labels[k]} · {str(before.get(k, ''))[:400]} → {str(v)[:400]}"
                )
        c["changes"] = c["changes"][-30:]
        c.update(plan=p, result=r, rev=rev)
    return dict(**r, rev=rev)


def excel(data, name):
    return Response(
        data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{name}.xlsx"'},
    )


class Export(BaseModel):
    rev: str
    reviews: dict[str, str] = Field(default_factory=dict)


@app.post("/api/export")
def export(req: Request, data: Export):
    with guard:
        c = case(req).copy()
    if c.get("rev") != data.rev:
        raise ValueError("核查版本已更新，请重新核查")
    return excel(workbook(c, c["plan"], c["result"], data.reviews), "AuditLens")


if Path("out").exists():
    app.mount("/", StaticFiles(directory="out", html=True), name="site")
