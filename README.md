# 审迹 AuditLens

面向电脑端的碳披露、合同付款、总账凭证与银行对账工作台。支持原文定位、数据复算、风险复核和工作底稿导出。

**没有文件也能试。** 在首页说说想查什么，例如「银行流水和账上对不上」，或直接点「查报告差额」。选定练习后可查证据、复核、导出模拟底稿。无需 API Key。详见[三步体验](docs/usage.md#没有文件先做一次练习)和[问题匹配的复用来源](docs/research/practice-mode.md)。

**有个数字就能算。** 在任一首页输入「2023年江苏用电十万度，排放是多少」，核对条件后选地点法，可预览 58.27 吨 CO₂、查看原表、改数、撤销和导出。见[用电试算步骤](docs/usage.md#用一句话试算用电排放)与[因子来源及中文数词处理](docs/research/electricity-trial.md)。

**想核对账单。** 点「核对电表和账单」或输入「上次1000，本次2250，倍率80，账单98 MWh」。确认可比后，看复算电量为什么比账单多 2000 kWh。[抄表操作](docs/usage.md#用电表读数核对账单) · [核对依据与适用范围](docs/research/meter-check.md)

在「碳排放审计」选「排放数据差异」，打开「月度证据」逐月复算外购电力。选择月份可查看原表行、报告因子、来源及适用年度。缺失项目可在「补充资料」回查。详见[月度核查步骤](docs/usage.md#外购电力月度核查)。

## 团队协作

请先阅读 [协作规范](AGENTS.md)。问题和设计需求统一登记到 [GitHub Issues](https://github.com/shu639/AuditLens/issues)，从最新 main 建立对应分支，完成验证后通过 PR 合并。

## 本地启动

### Windows 一键开发

安装 Node.js 24（含 npm）和 uv，在项目根目录双击 **一键启动开发.cmd**。首次运行会准备 Python 3.12 虚拟环境并安装前后端依赖，请保持联网。启动器确认页面和接口可访问后，自动打开 http://127.0.0.1:3000/ 。

- 保留启动窗口即可开发。前端支持热更新，后端文件变化时会重启，重启前请保存复核包。
- 回到窗口按回车，可停止本次启动的服务。已有服务会复用原配置，需在原窗口停止。两个服务均已运行时，重复双击只会打开页面。
- 默认前端端口为 3000，后端为 8732。端口冲突时不会强制结束其他程序，可在启动前设置环境变量 AUDIT_WEB_PORT 与 AUDIT_API_PORT。

### 首次使用与更换资料

需要引导时使用「没有文件也能试」。右侧「模拟案例」沿用普通核查流程，打开新案例会替换该工作台原会话。导入自己的资料时，按必填和选填分栏，从电脑或暂存区取用。选错版本后该栏清空，其他栏保留。核查前按[版本核对说明](docs/research/desktop-entry.md)检查文件身份。

### 暂存与跨工作台取用

点击主导航「资料暂存」添加电脑中的 PDF 或 XLSX。可在四个工作台的文件框下直接取用，也可继续本机选择或拖放。暂存副本在同一浏览器、同一站点保留 24 小时，未加密。请在个人设备使用并保留原件。详见[资料暂存](docs/usage.md#资料暂存)。

### 使用审迹助手

从碳审计发现、月度待核项、总账凭证或银行对账结果打开「审迹助手」，可解释复算差额、核对因子、起草补证意见或调整证据布局。所有修改先预览，确认后可撤销。默认在本机运行。选用个人 DeepSeek 时可双击 **一键启动协作.cmd** 在本机启动窗口隐藏输入密钥。详见[操作和隐私边界](docs/usage.md#审迹助手)。

### 构建并预览静态页面

在仓库根目录运行以下命令。

    .\scripts\start.ps1

打开 [碳排放审计](http://127.0.0.1:8732/)、[合同付款核查](http://127.0.0.1:8732/?payment=1)、[总账凭证核查](http://127.0.0.1:8732/?journal=1) 或 [银行对账](http://127.0.0.1:8732/?reconcile=1)。首次启动安装依赖并构建前端。只运行后端变动时可加 -SkipBuild 复用已生成的静态页面。端口被占用时可加 -Port 8733。模型密钥和数据库均为可选项。

## 代码导航

| 目录 | 工作内容 |
| --- | --- |
| [frontend](frontend) | Next.js 页面入口、碳审计、付款、总账和银行对账工作台、共享 PDF 预览、浏览器测试 |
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

开发时访问 http://localhost:3000 。Next.js 将 /api 请求转发到本机 8732，后端地址可通过 AUDIT_API_ORIGIN 覆盖。生产构建由 FastAPI 托管 frontend/out，使用同源 API。部署时保留单个后端进程，碳审计和付款案例在内存中保存两小时。总账和银行对账的复核意见只保留在当前页面，离开前请导出底稿。请在重启和热更新前导出复核包。

## 检查 Excel 原件

在任一工作台选择 XLSX 后，点「核查原表公式」查看漏项、失效引用或重复汇总，按单元格复核并导出底稿。原件不会执行或改写，业务核查仍需单独准备值表。[用两版虚构校园电力表练习](docs/research/workbook-audit.md)。

## 进一步阅读

[开源审计工具调研与总账核查设计](docs/research/audit-landscape.md) · [外购电力因子取证与适用边界](docs/research/electricity-factors.md) · [130 个项目索引](docs/research/audit-projects.md) · [审计实务与碳审计复用细节](docs/research/practice.md) · [银行对账的复用依据与验证](docs/research/bank-reconciliation.md) · [协作流程与六个开源实现](docs/research/review-assistant.md)

[操作指南](docs/usage.md) · [接口说明](docs/api.md) · [测试与评测](docs/evaluation.md) · [部署与模型配置](docs/deployment.md)

仅使用有权处理的资料。风险线索需人工复核，合成数据测试成绩不能代表真实企业报告的准确率。
