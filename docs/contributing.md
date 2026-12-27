# 团队协作指南

## 开发与验收范围

当前只面向电脑端。各工作台均按键盘、鼠标和桌面浏览器设计，考虑笔记本、外接显示器和分屏窗口。优先保证原文与核查结果并排阅读、表格可操作、常用按钮可见。暂不安排手机布局、触屏交互或移动端兼容测试。

浏览器回归覆盖 1280 × 720 和 1920 × 1080 两种桌面视口。页面整体应避免横向溢出，宽表格可在自身区域滚动。

## 按任务找到代码

| 任务 | 前端 | 后端 |
| --- | --- | --- |
| 碳审计 | frontend/features/carbon | backend/carbon |
| 合同付款 | frontend/features/payment | backend/payment |
| 总账凭证核查 | frontend/features/journal | backend/journal |
| 银行对账 | frontend/features/reconcile | backend/reconcile |
| 业务共用能力 | frontend/shared | backend/shared |
| 路由、布局、全局配置 | frontend/app | backend/main.py |
| 流程和规则回归 | frontend/tests | backend/tests |

前端通过 app/Workspace.tsx 选择工作台，各业务的图表和状态留在自己的目录。后端每个业务的 api.py 管理路由及可选会话，rules.py 负责确定性计算。碳报告的解析与导出分别在 data.py 和 output.py，付款业务对应 documents.py 和 report.py。总账以无会话方式逐次核查，模板与工作底稿位于 workbook.py。银行对账由 examples.py 生成独立模拟原表，rules.py 负责初筛和配对校验，workbook.py 生成底稿。复用上游代码请同步核对并保留[来源和许可](../backend/reconcile/NOTICE.md)。跨业务能力包括检索、表格解析、模型调用额度和文件路径。

各业务可以分别开发。涉及共享模块或 /api 接口时，先在任务中明确调用方、请求示例和响应变化，随代码同步更新 [接口文档](api.md) 和测试。评测脚本按 Python 模块运行，避免依赖某位成员机器上的绝对路径。

## 按 Issue 提交

开放式优化先排查和登记一批有明确依据、能独立验收的问题与设计需求，复用已有 Issue，按优先级逐项处理。详见[贡献指南](../CONTRIBUTING.md)和[团队工作约定](../AGENTS.md)。

1. 核对已有分支和 PR。新任务从最新 `origin/main` 建立专属分支，例如 `codex/42-evidence-filter`。同一任务接续已有分支。一个分支只处理一项可独立验收的改动。
2. 使用 [根目录说明](../README.md) 启动需要的服务。合并前运行受影响的检查，跨业务改动需验证所有工作台。
3. PR 目标为 main，正文单独一行写对应的 `Closes #42`，说明变更、影响模块、验证命令和结果。界面调整可附模拟数据截图。共享接口调整建议由调用方一起复核。
4. 验收及要求的检查与评审通过后合并，确认 Issue 关闭并安全快进本地 main。重新核对队列，从最新基线处理下一项。受阻时保留草稿，在 Issue 记录障碍。

## 常用检查

    .venv\Scripts\python.exe -m pytest -q
    npm.cmd --prefix frontend run build
    npm.cmd --prefix frontend run test:e2e

前两项无需启动服务。浏览器测试需要 Chrome 以及正在运行的完整网站，可通过 AUDIT_TEST_URL 指向单独的测试端口。仅运行单一业务可用 test:carbon、test:payment、test:journal 或 test:reconcile。测试产物进入 frontend/test-results，不提交到仓库。另可运行 `npm.cmd --prefix frontend run test:reconcile:large`，用根目录 .venv 生成两轮两侧各 5,000 笔的模拟资料，通过浏览器复核一对一与超出推荐范围的拆合分配，导出并逐行回读。

请给完整桌面回归独占一个本地测试站点，避免同时手工操作或并排运行另一套测试。服务对同一来源每自然分钟限制 100 次 API 请求。完整套件统计页面和直接发出的同站 API 请求，按过去 61 秒的实际次数为下一组预留空间，仅在组间按需等待，终端会显示等待时间。单项命令不等待。不同进程之间不共享计数，接连测试请留出一个完整窗口。

收到 HTTP 429 时测试会明确报错并返回非零状态，不会自动重发上传或导出。新增浏览器流程请沿用 `tests/setup.mjs` 中的 `desktopPage` 与 `apiGet`。若实测请求数超出单组预留值，先检查重复请求，再按需调整 `tests/pacing.mjs`。可用 `npm.cmd --prefix frontend run test:pacing` 离线检查时间边界和请求计数，无需启动浏览器或后端。

从旧目录升级时重新运行 npm.cmd --prefix frontend ci。根目录旧 node_modules、out、.next 和旧启动方式不再使用。Python 继续使用根目录 .venv。

## 数据与配置

环境变量示例在根目录 .env.example。Compose 读取根目录 .env，本地直接运行 Uvicorn 时在终端设置环境变量。真实报告、会话数据、密钥、截图、复核包和导出文件留在本地。新增测试优先用生成器创建模拟资料，避免提交真实审计数据。

新增、移动或移除应用运行文件时，按[部署清单检查](deployment.md#打包前核对文件范围)同步 `deploy/Dockerfile.dockerignore`。在含 Git 索引的目录运行 `python scripts/check_build_context.py`。可加 `--docker` 用合成占位文件验证实际构建范围。
