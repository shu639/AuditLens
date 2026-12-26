import asyncio, time
from contextlib import asynccontextmanager
from collections import defaultdict
from fastapi import FastAPI, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.exceptions import RequestValidationError
from .carbon import api as carbon
from .payment import api as payment
from .journal import api as journal
from .shared.runtime import FRONTEND

limits = defaultdict(int)
slots = asyncio.Semaphore(3)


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
app.include_router(carbon.router)
app.include_router(payment.router)
app.include_router(journal.router)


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
            else 2 * payment.SIZE + 4096
            if req.url.path == "/api/upload"
            else journal.POST_LIMIT
            if req.url.path in ("/api/journal/check", "/api/journal/export")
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


if FRONTEND.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="site")
