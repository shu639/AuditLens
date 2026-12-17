# 审迹 AuditLens 2.0

首页为碳排放报告核查，独立付款入口为 /?payment=1。运行 .\start.ps1 后打开 http://127.0.0.1:8732/ 。服务仅监听本机。已有旧版项目时请执行 npm.cmd ci、npm.cmd run build 后再启动。

## 碳审计工作流

1. 上传文本型 ESG 报告或碳排放报告（最多 300 页、50 MB、30000 个文本行），可选月度 XLSX（20 MB、360 个月），也可以直接选择三套虚拟案例。仅上传已获授权处理的文件。未覆盖图像、复杂版式、未识别的表格与自动提取的内容都需人工检查。
2. 选择报告年度、合并范围、组织边界和方法。月度模板前五列的列名和单位须保留，月份填 YYYY-MM，同月合并为一行。表中可用备注说明季节、产线或设备变化。电力因子使用 kgCO2e/kWh，需填来源。方法和边界留空时以审计人员确认的报告口径为准。地点法与市场法分别检查，一次只选择一套。只在核实可比性后勾选确认。
3. 点击页码核对原文，排除口径不同、单位未知或无关指标。遗漏项可搜索证据补录。检索和结构化草稿在本地运行。可选云端声明拆解需要用户确认脱敏片段，服务端只允许删减或使用 █ 遮挡。模型提出的问题供复核，规则负责独立计算。未配置密钥时不会发起模型请求。AI 假设与监管部门实际通报分开显示。
4. 审计实施页查看总览、审计发现和补充资料。点图形和证据编号核对原始依据。三套示例预先确认业务口径，分别演示声明矛盾、外购电量复算和单位电耗异常。第二例的三个差异均源于同一处 516 吨差额，禁止叠加。样本少于六个月时不作统计离群判断。5% 是内部优先级阈值，不是监管重要性标准。
5. 导出九表 XLSX 和 PDF。台账明细含 Excel 复算公式，年度对照、定性发现和 PDF 是当时版本的快照。整改时可录入解释、责任人、措施、期限和意见，追加台账或报告并保留历史发现。更换报告后重新确认摘录与计划。未命中旧异常时需人工核实后关闭。
6. 跨日处理须在两小时内下载原报告、当前台账和加密 ZIP，另行保管密码。复核包仅包含已执行版本的结构化记录、文件摘要、证据索引及历史，不包含原始文档或未执行草稿。恢复校验 SHA-256，重新生成当前结果。不同资料必须勾选导入新版本。请仅使用来源可信的包，文件摘要不能认证提供者身份。单次最多保留 20 个历史版本，复核包解压限 12 MB。

## 碳模块接口与评测

API 前缀 /api/carbon。POST upload 接收 report 和可选 ledger，demo/0 至 demo/2 可直接运行案例。GET current、info、original、template 分别获取会话、知识库与评测、原件和模板。POST extract、plan、check、review、recheck、export、restore 对应声明提取、计划、检查、复核、更新资料、导出、恢复。DELETE current 清除碳审计会话。后续写请求带 X-Audit: 1 和 X-Case，复用 HttpOnly 会话 Cookie。碳审计使用独立会话，保留期两小时，默认最多六个并存项目。部署时保持单进程。

    uv pip install pytest fastembed
    .venv\Scripts\python -m pytest -q test_audit.py test_carbon.py
    $env:LOCAL_ENCODER="BAAI/bge-small-zh-v1.5"
    .venv\Scripts\python carbon_eval.py
    node carbon_smoke.mjs
    node smoke.mjs

carbon_cases.json 按种子重建 50 套模拟资料，前 30 套为开发集，后 20 套使用不同企业、不同排序及文字模板。每份标注依次为声明矛盾、电力差异、单位电耗离群、异常重复。评测使用当前生成器基于种子给出的预期标签。两组仍共享生成器及部分数值规律，不代表第三方盲测。证据指标检查发现是否命中至少一项预期来源，Recall@5 每份报告统计三个目标片段。基础核对使用单个关键词、逐行乘法及固定阈值。实际耗时因硬件和模型缓存而异，未测人工时间节约。云端能力不在本地评测内。演示资料及例子不作为鉴证结论。

## 合同付款模块

单份人民币采购合同的付款核查工具。输入一份文本 PDF 和首表为付款记录的 XLSX，在浏览器确认阶段、证据与日期，导出六表工作底稿。

## 本地启动

Windows 需要 Node 24、uv 和 Python 3.12。第一次运行安装依赖并构建静态站点。

    .\start.ps1

访问 http://127.0.0.1:8732 。修改前端后执行 npm.cmd run build，修改后端后重启服务。只启动一个 Uvicorn 进程，案例存储于进程内存，每个浏览器会话有一个当前案例，有效期两小时。请在刷新或重启前导出，浏览器刷新不会恢复编辑进度。

## 三分钟演示

1. 首页打开「智能设备采购」。合同总额 100 万元，累计付款 108 万元，验收款超额 8 万元。这两处 8 万元来自同一批流水。
2. 点击验收款阶段超额，定位第二条第 2 款。打开关联流水，对照 40 万和 28 万两笔支付与 60 万元上限。
3. 质保金缺少单独核实的到期日。选择「调整依据」，若确认验收日为 2025-04-02 且一年期无其他变更，把质保金最早支付日设为 2026-04-02 并填写来源。重新核查后观察证据不足如何变为提前释放。
4. 在「审计发现」中填写复核意见，在「补充资料」中查看后续程序，导出底稿。重新核查会清空前一版复核意见。
5. 另外两个案例分别演示疑似重复和第三方收款、已提供记录中未发现异常。所有案例均为模拟资料。

## 自带资料的检查清单

- PDF 上限 20 MB、100 页、2500 个文本片段。扫描件需先做 OCR。当前使用文本块定位，多栏、旋转或跨页条款需人工确认。
- Excel 上限 20 MB，第一张表第一行为列名，最多 5000 行、80 列。公式先粘贴为值，日期使用 YYYY-MM-DD，金额为人民币元。模板带有示例，上传前替换全部样本行。
- 必填付款日期、金额、收款单位。另可映射流水编号、合同编号、摘要和交易状态。仅凭已提供字段判断，缺少合同号时需自行确认上传范围。失败、撤销、未生效和截止日后记录不计入。退款和冲销以负数计入，系统不会自动去重。
- 摘要包含唯一阶段名时自动归类，否则在付款流水中手动指定并重新核查。每条流水只能属于一个阶段，跨阶段付款需先拆行并保留凭证关联。
- 逐一对照付款计划和原文。最早付款日为审计人员核实后填写的可支付日期，并不自动推算验收、节假日或补充协议。固定金额的阶段比例填 0。金额以 Decimal 核算，阶段上限合计须等于合同总额。
- 疑似重复按相同流水编号或同日同收款方同额识别。不同阶段的同额付款也可能被标记。退款候选仍需比对原始凭证。导出时汇总和对照含可复算公式，发现文字为当时快照。
- 仅使用有权处理的资料。启用云端模型后先检查脱敏片段再确认，自动脱敏可能漏掉名称等信息。付款表不交给模型。服务器会接收原始上传，未确认云端提取时使用本地规则。退出前可点删除资料。

## 架构与接口

Next.js 静态前端使用 Tailwind、ECharts、PDF.js。FastAPI 处理上传和导出。PyMuPDF 读取条款与坐标，openpyxl 读取原始行，XlsxWriter 写底稿。BM25、向量与 RRF 融合后按金额和触发词重排，供脱敏预览及可选 LangGraph 工作流使用。规则草稿直接解析全文。仅启用模型时执行首轮六片段提取、结构校验、引文比对和最多一次扩展到十二片段的重试。模型不负责金额判断。

- POST /api/sample/{0,1,2} 或 /api/upload 建立会话，上传字段为 contract、ledger。请求头 X-Audit 为 1。
- GET /api/pdf?id=案例编号 读取原文，GET /api/template 下载模板，GET /api/info 读取已保存评测。
- 后续 POST 请求带 X-Case 案例编号和会话 Cookie。/api/extract 只接受确认的片段及删减遮挡。/api/check 提交修订后的计划并生成结果版本。/api/export 接收 rev 和 reviews 生成底稿。DELETE /api/current 删除当前会话。
- 本地默认可用哈希向量和内存检索。安装 fastembed 并设置 LOCAL_ENCODER=BAAI/bge-small-zh-v1.5 可使用 CPU 中文向量。初次需联网获取模型。本机启动脚本检测到已有模型和包会选择离线方式。设置 DATABASE_URL 后使用 pgvector 临时表做向量排序，事务结束即删除。

## 云服务器

建议起步 2 核 4 GB Linux，已安装 Docker Compose。构建前端时如内存不足，可在构建机预构建镜像。未实测此规模的并发容量。域名解析到服务器并开放 80/443，解包后在项目根目录执行以下命令。

    cp .env.example .env
    sed -i "s/^DB_PASSWORD=.*/DB_PASSWORD=$(openssl rand -hex 24)/" .env
    # 将 SITE 改为自己的域名，如 audit.example.org
    docker compose config --quiet
    docker compose up -d --build
    docker compose ps
    docker compose logs --tail=60 web gateway

SITE=:80 仅供本地 HTTP 测试。使用真实域名时 Caddy 自动处理 HTTPS。首次建立数据库时 init.sql 启用 vector。PostgreSQL 仅供内部访问。网关地址在 Dockerfile 和 compose.yaml 中保持一致。请勿直接对外暴露 Uvicorn 端口。部署后用模拟案例检查证书、上传、导出、隔离和删除，再考虑向访客开放。

配置 LOCAL_ENCODER 后可在开放服务前执行以下命令将模型预热到持久卷。

    docker compose run --rm web python -c "from documents import vectors; print(vectors(['付款']).shape)"

可选模型配置须同时提供 MODEL_URL（完整 HTTPS chat/completions 地址）、MODEL_NAME 和 MODEL_KEY，留空则关闭。INPUT_CNY_PER_M 与 OUTPUT_CNY_PER_M 分别为每百万输入输出 token 的人民币价格。每日按 DAILY_CALLS 和 DAILY_CNY / CALL_RESERVE_CNY 较低值限额，失败重试也占用。预留单价应覆盖单次最坏成本，这是估算控制，另在供应商侧设置实际扣费上限。限额数据库只记录日期与次数。勿将 .env、真实合同和密钥打包或提交。

## 验证和实验

    uv pip install pytest fastembed
    .venv\Scripts\python -m pytest -q test_audit.py
    $env:LOCAL_ENCODER="BAAI/bge-small-zh-v1.5"
    .venv\Scripts\python evaluate.py
    node smoke.mjs

浏览器测试需本机 Chrome 与 8732 服务，生成 home.png、phone.png、work.png 及 example.xlsx。evaluate.py 重新生成 metrics.json，包含 50 份合成条款集、150 条目标条款和 200 组付款记录。Recall@5 衡量前五条覆盖的目标条款比例，F1 按每组流水的发现标题集合做微平均。模板和付款条件重排均在同一开发集上迭代，不能当作独立真实测评。

仅在明确配置且愿意产生调用费用时运行 .venv\Scripts\python compare_models.py。脚本只发送内置模拟资料，对比全文单次、检索单次和带引文校验的提取，记录耗时、调用次数、令牌及估算成本至 cloud-results.json。当前交付不含云模型实测成绩。
