"""Offline browser fixture for the production assistant endpoint. Local and synthetic."""

import asyncio
import json
import os
import secrets
import socket
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import httpx
import uvicorn

from backend.assistant import api
from backend.main import app


def main():
    os.environ.pop("DEEPSEEK_API_KEY", None)
    api._desktop_key = secrets.token_hex(24)
    counts = []

    async def fake(request):
        assert str(request.url) == api.ENDPOINT
        assert request.headers["authorization"] == "Bearer " + api._desktop_key
        data = json.loads(request.content)
        user = json.loads(data["messages"][1]["content"])
        assert set(user) <= {"workspace", "question", "refs", "signal", "previous"}
        assert api._desktop_key.encode() not in request.content
        question = user["question"]
        counts.append(question)
        if question == "模拟中止":
            await asyncio.sleep(1)
        if question == "模拟余额不足":
            return httpx.Response(402, text="DO_NOT_DISPLAY_FIXTURE")
        action = "fees" if user["refs"] else "reading"
        refs = [] if question == "模拟错误引用" else user["refs"]
        content = json.dumps({"action": action, "refs": refs})
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": content}, "finish_reason": "stop"}],
                "usage": {"total_tokens": 108},
            },
        )

    api.provider = lambda: httpx.AsyncClient(transport=httpx.MockTransport(fake))
    with tempfile.TemporaryDirectory() as directory, socket.socket() as sock:
        os.environ.update(
            QUOTA_DB=str(Path(directory) / "fixture.db"),
            DAILY_CALLS="12",
            DAILY_CNY="12",
            CALL_RESERVE_CNY="1",
        )
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        server = uvicorn.Server(
            uvicorn.Config(app, log_level="warning", access_log=False)
        )
        worker = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        worker.start()
        try:
            start = time.monotonic()
            while not server.started:
                if not worker.is_alive() or time.monotonic() - start > 10:
                    raise RuntimeError("Local fixture did not start")
                time.sleep(0.04)
            subprocess.run(
                ["node", "tests/assistant-provider.mjs"],
                cwd=Path(__file__).resolve().parents[2] / "frontend",
                env={
                    **os.environ,
                    "AUDIT_TEST_URL": f"http://127.0.0.1:{port}",
                    "AUDIT_TEST_FIXTURE": "offline",
                },
                check=True,
                timeout=140,
            )
        finally:
            server.should_exit = True
            worker.join(8)
            api._desktop_key = ""
        assert len(counts) == 5 and len(set(counts)) == 5
        print("Verified five requests to the in-process mock. No retries.")


if __name__ == "__main__":
    main()
