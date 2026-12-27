"""Optional local launch with an in-memory key, entered without echo."""

import argparse
import getpass
import os
import warnings
import webbrowser

import uvicorn

from backend.main import app

from . import api


def ask() -> str:
    # getpass would otherwise warn and fall back to echoing on redirected input.
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            return getpass.getpass("DeepSeek API Key（隐藏输入，回车跳过） ").strip()
        except (getpass.GetPassWarning, EOFError, OSError):
            print("当前窗口无法隐藏输入，继续使用本机模式。")
            return ""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8732)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("端口无效")
    os.environ.pop("DEEPSEEK_API_KEY", None)
    api._desktop_key = ask()
    if not api.available_key():
        api._desktop_key = ""
        print("未配置有效密钥，仍可使用本机建议。")
    else:
        print("密钥仅在当前服务进程有效。每次调用前，仍需在页面确认。")

    class DesktopServer(uvicorn.Server):
        async def startup(self, sockets=None):
            await super().startup(sockets=sockets)
            if self.started and args.open:
                webbrowser.open(f"http://127.0.0.1:{args.port}/?reconcile=1")

    try:
        DesktopServer(uvicorn.Config(app, host="127.0.0.1", port=args.port)).run()
    finally:
        api._desktop_key = ""


if __name__ == "__main__":
    main()
