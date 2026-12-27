import asyncio
import time
from collections import defaultdict
from contextlib import asynccontextmanager

from fastapi import FastAPI, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .assistant import api as assistant
from .carbon import api as carbon
from .journal import api as journal
from .payment import api as payment
from .reconcile import api as reconcile
from .shared.runtime import FRONTEND
from .workbook import api as workbook

limits = defaultdict(int)
slots = asyncio.Semaphore(3)
POST_LIMITS = {
    "/api/assistant/propose": 4096,
    "/api/carbon/opinion": 16 * 1024,
    "/api/carbon/upload": 83 * 1024 * 1024,
    "/api/carbon/restore": 83 * 1024 * 1024,
    "/api/carbon/recheck": 83 * 1024 * 1024,
    "/api/upload": 2 * payment.SIZE + 4096,
    "/api/workbook/check": workbook.SIZE + 65536,
    "/api/workbook/export": workbook.POST_LIMIT,
    "/api/journal/check": journal.POST_LIMIT,
    "/api/journal/export": journal.POST_LIMIT,
    "/api/reconcile/check": reconcile.POST_LIMIT,
    "/api/reconcile/combinations": reconcile.POST_LIMIT,
    "/api/reconcile/export": reconcile.POST_LIMIT,
}


def clean():
    carbon.purge()
    payment.purge()
    for key in list(limits):
        if key[1] != int(time.time() / 60):
            limits.pop(key)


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
app.include_router(assistant.router)
app.include_router(carbon.router)
app.include_router(payment.router)
app.include_router(journal.router)
app.include_router(workbook.router)
app.include_router(reconcile.router)


@app.middleware("http")
async def protect(req, call_next):
    if not req.url.path.startswith("/api/"):
        return await call_next(req)
    if req.method != "GET" and req.headers.get("x-audit") != "1":
        return Response(status_code=403)
    if req.method == "POST":
        length = req.headers.get("content-length", "")
        maximum = POST_LIMITS.get(req.url.path, 2 * 1024 * 1024)
        if (
            not length.isascii()
            or not length.isdigit()
            or len(length) > 12
            or int(length) > maximum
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
    if req.url.path == "/api/carbon/opinion":
        return JSONResponse({"detail": "请核实当前事项、确认状态和意见内容"}, 422)
    if req.url.path.startswith("/api/workbook/"):
        return JSONResponse({"detail": "请提供 XLSX 原件和对应核查版本"}, 422)
    if req.url.path.startswith("/api/assistant/"):
        return JSONResponse(
            {"detail": "请核对勾选的原行，移除密钥、长编号或敏感内容"}, 422
        )
    if req.url.path.startswith("/api/reconcile/"):
        return JSONResponse(
            {"detail": "请检查两份表格、案例编号、日期窗口和对账版本"}, 422
        )
    return JSONResponse({"detail": "请检查必填字段、日期、金额和付款阶段"}, 422)


@app.exception_handler(ValueError)
async def invalid_value(req, e):
    return JSONResponse({"detail": str(e)[:160]}, 422)


if FRONTEND.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="site")
