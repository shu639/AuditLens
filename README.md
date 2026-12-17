# 审迹 AuditLens

面向碳排放披露与合同付款核查的审计辅助工具。支持原文定位、数据复算、风险复核和工作底稿导出。

## 本地启动

Windows 用户准备 Node.js 24、uv 和 Python 3.12。在仓库根目录运行以下命令。

    .\scripts\start.ps1

打开 [碳排放审计](http://127.0.0.1:8732/) 或 [合同付款核查](http://127.0.0.1:8732/?payment=1)。首次启动安装依赖并构建前端。只运行后端变动时可加 -SkipBuild 复用已生成的静态页面。端口被占用时可加 -Port 8733。模型密钥和数据库均为可选项。

## 代码导航

| 目录 | 工作内容 |
| --- | --- |
| [frontend](frontend) | Next.js 页面入口、碳审计和付款工作台、共享 PDF 预览、浏览器测试 |
| [backend](backend) | FastAPI 接口、业务规则、文件解析、检索、底稿和测试 |
| [backend/benchmarks](backend/benchmarks) | 离线评测、合成案例标签和网站展示的评测结果 |
| [deploy](deploy) | Docker 镜像、Caddy 网关、数据库初始化 |
| [scripts](scripts) | 本地启动脚本 |
| [docs](docs) | 团队协作、使用、接口、验证和部署说明 |

## 多人开发

前后端可独立热更新。新成员请先看 [协作指南](docs/contributing.md)，按业务目录认领任务。以下命令假设在仓库根目录，Windows 使用 PowerShell。

**终端一 · 后端**

    uv venv --python 3.12
    uv pip install -r backend/requirements.txt pytest
    .venv\Scripts\python.exe -m uvicorn backend.main:app --reload --reload-dir backend --port 8732

**终端二 · 前端**

    npm.cmd --prefix frontend ci
    npm.cmd --prefix frontend run dev

开发时访问 http://localhost:3000 。Next.js 将 /api 请求转发到本机 8732，后端地址可通过 AUDIT_API_ORIGIN 覆盖。生产构建由 FastAPI 托管 frontend/out，使用同源 API。部署时保留单个后端进程，案例在内存中保存两小时。请在重启和热更新前导出复核包。

## 进一步阅读

[操作指南](docs/usage.md) · [接口说明](docs/api.md) · [测试与评测](docs/evaluation.md) · [部署与模型配置](docs/deployment.md)

仅使用有权处理的资料。风险线索需人工复核，合成数据测试成绩不能代表真实企业报告的准确率。
