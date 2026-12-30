# 测试与科研评测

所有命令从仓库根目录运行。浏览器测试使用已启动的服务与本机 Chrome，默认访问 8732 端口，可用 AUDIT_TEST_URL 指定本地测试地址。浏览器输出保存在 frontend/test-results/。评测脚本会更新 backend/benchmarks/results/ 下的文件，只有需要更新基线时才提交结果。

## 碳审计

    uv pip install pytest fastembed
    .venv\Scripts\python -m pytest -q backend/tests
    $env:LOCAL_ENCODER="BAAI/bge-small-zh-v1.5"
    .venv\Scripts\python -m backend.benchmarks.carbon_eval
    npm.cmd --prefix frontend run test:carbon
    npm.cmd --prefix frontend run test:months
    npm.cmd --prefix frontend run test:payment

carbon_cases.json 按种子重建 50 套模拟资料，前 30 套为开发集，后 20 套使用不同企业、不同排序及文字模板。每份标注依次为声明矛盾、电力差异、单位电耗离群、异常重复。评测使用当前生成器基于种子给出的预期标签。两组仍共享生成器及部分数值规律，不代表第三方盲测。证据指标检查发现是否命中至少一项预期来源，Recall@5 每份报告统计三个目标片段。基础核对使用单个关键词、逐行乘法及固定阈值。实际耗时因硬件和模型缓存而异，未测人工时间节约。云端能力不在本地评测内。演示资料及例子不作为鉴证结论。

### 冻结报告回归

直接在根目录运行 `.venv/bin/python -m backend.benchmarks.scope_eval`，Windows 用 `.venv\Scripts\python.exe -m backend.benchmarks.scope_eval`。该命令以临时目录执行原有评测，比较已提交的 50 组种子、企业、模板、标签、分组和预测，另从模拟台账电量与预设差额重算范围二披露数，分别验证数值、单位、年度、页码与证据标签。不会改写原评测文件。未配置 LOCAL_ENCODER 时使用本机字符哈希，其检索结果应与指定嵌入模型区分。冻结样本不代表真实企业准确率。

运行 `npm --prefix frontend run test:scopes` 从工作台上传第 31 份报告和追加多列歧义的模拟件。验证 PDF 高亮、留空待核、人工修正、排除、导出和证据回查。源码与上游验证依据见[项目索引 L 组](research/audit-projects.md#l-排放数据提取与核对)和[开源归属](../backend/carbon/NOTICE.md)。

## 验证和实验

    uv pip install pytest fastembed
    .venv\Scripts\python -m pytest -q backend/tests/test_audit.py
    $env:LOCAL_ENCODER="BAAI/bge-small-zh-v1.5"
    .venv\Scripts\python -m backend.benchmarks.evaluate
    npm.cmd --prefix frontend run test:payment

浏览器测试需本机 Chrome 与 8732 服务，生成 home.png、payment-laptop.png、work.png 及 example.xlsx。evaluate.py 重新生成 metrics.json，包含 50 份合成条款集、150 条目标条款和 200 组付款记录。Recall@5 衡量前五条覆盖的目标条款比例，F1 按每组流水的发现标题集合做微平均。模板和付款条件重排均在同一开发集上迭代，不能当作独立真实测评。

仅在明确配置且愿意产生调用费用时运行 .venv\Scripts\python -m backend.benchmarks.compare_models。脚本只发送内置模拟资料，对比全文单次、检索单次和带引文校验的提取，记录耗时、调用次数、令牌及估算成本至 cloud-results.json。当前交付不含云模型实测成绩。

## 原表公式

从根目录运行 `.venv/bin/python -m pytest -q backend/tests/test_workbook.py` 和 `npm --prefix frontend run test:workbook`。Windows 用 .venv 下的 Scripts 解释器和 npm.cmd。浏览器从四个工作台选择本机文件或取用暂存件，核对原件摘要、复核记录、公式文本安全、普通值表导入拦截、两版校园月度核算和 10,003 个公式的工作簿。计时含桌面点击、文件上传、后端分析和响应，不含人工判断。测量仅供回归比较。见[复做资料](research/workbook-audit.md)。

## 碳复核意见回归

运行 `.venv/bin/python -m pytest -q backend/tests/test_carbon_review.py backend/tests/test_assistant.py`、`npm --prefix frontend run test:assistant:unit` 和 `npm --prefix frontend run test:carbon-review`。工作台从排放差异与校园缺月两组模拟资料验证定位、解释、放弃、编辑、保存、撤销、手工更新冲突、错误数字、跨来源响应和导出回读。浏览器用受控响应模拟模型，后端另用 MockTransport 验证请求边界。未调用真实模型。完整 `test:e2e` 也按站点原限流顺序执行此组。

另用 `.venv/bin/python -m backend.benchmarks.carbon_review_eval` 按冻存的 50 个种子恢复模拟报告和台账，对每个发现组合四种核查步骤与长短两种表述，核实确认内容与撤销后的原状态。该脚本不改冻结标签，不测分类准确率，不含浏览器或供应商请求。

## 总账协作回归

`.venv/bin/python -m pytest -q backend/tests/test_journal.py backend/tests/test_journal_review.py backend/tests/test_assistant.py` 核对取数、类型、跨凭证和跨版本保护、操作重放、撤销、标识复用、XLSX 文本与公式。`npm --prefix frontend run test:journal-review` 从默认首页点击总账入口，验证两档桌面尺寸、手工意见隔离、失效的旧建议、逐次授权与模拟错引、全量导出。另生成含 5,000 条分录的单张模拟凭证，从三个引用回到原行 5,001，回读借贷差额、状态及补证事项。测试没有向真实模型发送资料。

## 首屏与证据换版

执行 `npm --prefix frontend run test:entry`。四个桌面入口分别检查 1280×720 与 1920×1080 的标题、模板、必填项、案例、焦点、长文件名、误拖、空件、多件和移除。另测 50 MB 的碳 PDF、20 MB 的 XLSX 及各超一字节。边界文件只测试选择行为，不用于检验解析能力。

在碳与合同入口先选合法资料，触发 Chromium 的原生 cancel 事件，再选错文件并尝试开始。核对未发出业务请求，再从暂存按摘要选同名新版本，验证另一栏原件的 PDF 响应、预览和两份文件的完整摘要。读回底稿，核对原表第 2 行，碳台账为 117,654 kWh，按模拟因子得到 58.827 tCO₂e。合同明细为 307,654 元。另验收选择电脑文件后点击合同示例不会提交该文件。`.venv/bin/python -m pytest -q backend/tests/test_audit.py` 单独验证合同会话与说明表、付款行的对应关系。

## 无文件练习

运行 `.venv/bin/python -m pytest -q backend/tests/test_practice.py`、`npm --prefix frontend run test:practice:unit` 和 `npm --prefix frontend run test:practice`。浏览器组已纳入 `test:e2e`。Windows 用 .venv 下的 Scripts 解释器和 npm.cmd。

- 核对 13 个标题和另写的日常用语、组合输入、全角字、嵌套词、重复词、无匹配、跨业务问题。仅验证这些用例，不据此推算实际口语识别率。
- 用合成请求验证 Cookie 错槽、模式参数歧义、旧页删除、导入和复核包边界。在 Chromium 中先从空白首页进入，验证原文、助手草稿、人工改写与确认、撤销和导出。再保留普通会话和待上传文件，跨工作台完成四类练习，回读 XLSX 中的模拟标识和明细。模拟配置 GET 中断后主动重载。
- 检查 1280×720 与 1920×1080。监听测试页面的网络请求，核对首页输入标记和未选用文件不会传出。此项不覆盖第三方输入法、真实客户环境、Windows 语音识别或 Office 渲染。

## 无文件用电试算

运行 `npm --prefix frontend run test:trial:unit` 检查数词、单位、公式、地域与年度、来源页和 CSV 字段。启动配套后端、构建前端后运行 `npm --prefix frontend run test:trial`，该组也纳入 `test:e2e`。在 1280×720 和 1920×1080 检查试算窗口，使用四个工作台入口，检查中英文输入、补填、拒绝混用、确认和撤销。在浏览器下载 CSV 后用 Python 的 csv 和 Decimal 逐行回读并重算。试算期间监听异常请求，退出后实际提交预选的合成 PDF 并核对摘要。来源及人工复核步骤见[试算说明](research/electricity-trial.md)。

## 电表与账单核对

运行 `npm --prefix frontend run test:meter:unit` 检查口语、日历、精度、单位、负差和撤销。构建前端并启动配套后端，再运行 `npm --prefix frontend run test:meter` 或完整的 `test:e2e`。前者在 1280×720 从首页输入四个数字，在 1920×1080 用点选和校园交接表实测。导出的两份 CSV 用 Python Decimal 按行比对。先以口语和逐格输入验证同量错期被阻止，再核实同量同期可确认。监听试算期间的请求，核对退出后正式提交的合成 PDF 摘要和原值。

## 电力排放口径回归

执行 `.venv/bin/python -m pytest -q backend/tests/test_factor_boundaries.py` 与 `npm --prefix frontend run test:factors`。浏览器分别载入江苏地点法、产品碳足迹、同口径差异及独立台账，检查原表号和高亮、助手单位、冲突月份原行与三种导出。底稿 01、03、06 留下不兼容原因，05 中不得产生跨口径差额。原表和限制见[因子取证说明](research/electricity-factors.md)。
