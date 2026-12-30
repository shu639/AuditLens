# 后端接口与数据流

## 无文件用电试算

首页问题、点选条件、预览、确认和撤销仅保留在浏览器组件内。关闭弹窗清空试算。CSV 在本机生成，包含校验后的电量和变更历史，不包含自由提问。无试算 API、会话写入或模型请求。点开公告才会访问外部来源。另选固定练习时仅使用该练习编号。

## 电表与账单核对

解析、日期检查、十进制复算、撤销和 CSV 导出均在浏览器内完成。没有抄表 API，不写原项目、排放试算或暂存区。导出含操作历史、原电量、可比性确认与待补证说明，不含提问全文。关闭即清空内存记录，已下载的文件由用户管理。

## 模拟体验与普通会话

练习选择由浏览器的固定目录完成，无自由文本查询 API。选定的碳、合同练习从 `POST /api/carbon/demo/{n}?practice=1`、`POST /api/sample/{n}?practice=1` 开始。后续访问原件、执行核查、查看声明、编辑规则、保存意见和导出也带一次 `practice=1`。不带参数沿用普通会话。会话接口收到重复或非 1 的参数会返回 422。

练习使用 `carbon_practice` 或 `audit_practice` 的 HttpOnly Cookie，服务端再次比对会话模式，禁止练习上传、恢复项目或打包为正式复核包。碳练习仅接受内置的模拟整改版本。会话写入继续校验 X-Case。练习退出的 DELETE current 也要求匹配 X-Case，防止旧标签页删除新练习。练习共用既有容量、期限与限流。总账和银行按既有示例编号无状态重算，并在示例来源文件名标出模拟性质。

## 碳模块接口与评测

API 前缀 /api/carbon。POST upload 接收 report 和可选 ledger，demo/0 至 demo/2 可直接运行案例。GET current、info、original、template 分别获取会话、知识库与评测、原件和模板。POST extract、plan、check、review、recheck、export、restore 对应声明提取、计划、检查、复核、更新资料、导出、恢复。DELETE current 清除碳审计会话。后续写请求带 X-Audit: 1 和 X-Case，复用 HttpOnly 会话 Cookie。碳审计使用独立会话，保留期两小时，默认最多六个并存项目。部署时保持单进程。

执行核查后，GET rules 返回当前 rules、defaults、version 和 ruleVersion。POST rules 提交 rules、version 和 ruleVersion，版本冲突返回 409。仅允许修改九类规则的 weight 和 terms。GET statements 的 sections 按章节和风险等级汇总全部声明。POST export 的 kind 可选 xlsx、pdf、docx 或 zip。加密复核包格式 3 保存规则、历史配置与人工判断，仍可恢复格式 2。

`result.coverage` 列出外购电力按月计数。按 `year` 生成十二条 `months`，包含 `month`、原表 `row`（缺月为 null）、`status`、`issues`（code、label、action、blocking）。`supplied` 为本年度行数，`excluded` 为非本年行数，`aligned` 为可比行数，`eligible` 为复算条件满足的月份，`calculated` 和 `compared` 分别为已复算及有月度披露可比较的月数，`pending` 为含任一提示的月数。`disabled` 只列 CA-08 至 CA-10 中被排除的程序。排除 CA-10 后条件仍展示，calculated 和 compared 均为 0。

原台账 `ledger` 保留可选字符串 `factorYear`，不回填计划值。`result.rows` 通过 `sourceId` 关联 `coverage.sources` 中本版 EF 编号、title、year、origin、yearOrigin 和 refs。未提供有效来源时不分配编号。refs 和 factorRef 是从零开始的报告 chunks 下标，对应 Excel 的 E 序号需加 1。原行号从工作表第一行算起。月度资格由后端重算，旧复核包无需写入派生结果。

`result.electricity` 中的 `gas` 标记当年启用的电力排放与因子气体口径，混合或未提供时为空。`codes` 是报告层面发现的冲突，`issues` 合并本期台账的冲突提示，`refs` 和 `sourceRefs` 分别指向指标与匹配的来源、年度。`reportMatchesTemplate` 只表示没有识别到与 CO₂e 模板相冲突的报告口径，不能证明项目适用。`rows[].factorConflict` 可含 footprint、gas、approach、vintage。读取 `comparisons[].unit` 和 `metrics[].standard`，不可固定写 tCO2e。

### 碳意见复核

执行后的 `reviewTargets` 按本版发现编号或 `MONTH-YYYY-MM` 列出依据、建议模板、版本标识 revision、原意见和关闭状态。月份仅包含待核项。缺月的 refs、rows 都为空。POST `/api/carbon/opinion` 限 16 KiB，沿用 X-Audit、X-Case 和会话 Cookie。只接受以下字段。

| 字段 | 约束 |
| --- | --- |
| target、version、revision、cursor | 当前事项、本次版本、事项的 64 位摘要、当前 log 长度。保存前在会话锁内重查 |
| confirmed、after | 必须显式为布尔 true。修改后的意见最多 1200 字，按本项证据核验数值原句 |
| intent、source | 只接受 brief、note、proof、factor、correct 及 本机规则、deepseek-flash。记录的是客户端所报建议来源，不能当作身份认证 |
| undo | 可选，从 1 开始的原记录号。仅能恢复同一事项当前版本最近一次有效确认，after 必须与改前内容完全一致 |

成功返回更新后的核查对象。记录改变、会话切换或版本过期返回 409，内容无效返回 422。既有人工 POST review 可附 caseVersion、cursor 防止旧界面覆盖。导入复核包会重建会话标识，历史保留，不能以旧版本记录直接撤销。

## 付款核查接口

Next.js 静态前端使用 Tailwind、ECharts、PDF.js。FastAPI 处理上传和导出。PyMuPDF 读取条款与坐标，openpyxl 读取原始行，XlsxWriter 写底稿。BM25、向量与 RRF 融合后按金额和触发词重排，供脱敏预览及可选 LangGraph 工作流使用。规则草稿直接解析全文。仅启用模型时执行首轮六片段提取、结构校验、引文比对和最多一次扩展到十二片段的重试。模型不负责金额判断。

- POST /api/sample/{0,1,2} 或 /api/upload 建立会话，上传字段为 contract、ledger。请求头 X-Audit 为 1。响应 hashes 依次返回合同 PDF、付款明细 XLSX 的原始字节 SHA-256，导出时列在 01 核查说明表末。合同预览始终使用 /api/pdf，不能通过存在 hashes 字段推断工作台。
- GET /api/pdf?id=案例编号 读取原文，GET /api/template 下载模板，GET /api/info 读取已保存评测。
- 后续 POST 请求带 X-Case 案例编号和会话 Cookie。/api/extract 只接受确认的片段及删减遮挡。/api/check 提交修订后的计划并生成结果版本。/api/export 接收 rev 和 reviews 生成底稿。DELETE /api/current 删除当前会话。
- 本地默认可用哈希向量和内存检索。安装 fastembed 并设置 LOCAL_ENCODER=BAAI/bge-small-zh-v1.5 可使用 CPU 中文向量。初次需联网获取模型。本机启动脚本检测到已有模型和包会选择离线方式。设置 DATABASE_URL 后使用 pgvector 临时表做向量排序，事务结束即删除。

## 总账凭证核查

前端从 `/?journal=1` 进入，接口前缀 `/api/journal`。POST 使用 multipart/form-data 和请求头 `X-Audit: 1`，无需使用碳审计与付款模块的 Cookie。核查和导出分别处理本次上传。服务端不建立总账会话，不调用外部模型，仅缓存内置的模拟模板。

| 方法和路径 | 参数 | 输出 |
| --- | --- | --- |
| GET /info | 无 | 规则版本、名称、方法、后续程序、模板列和案例名称 |
| GET /template | 可选 example 取 0、1 或 2，默认 0 | 带示例数据的序时账 XLSX |
| POST /check | 文件 ledger 或编号 example 二选一。可选 threshold、sourceRows、sourceDebit、sourceCredit | 原件摘要 digest、版本指纹 revision、实际列名 columns、控制数 controls、总体 totals、命中数 counts、重复组 groups、逐凭证 entries 及原行 lines。citationRefs 为每张凭证的窗口原行索引 |
| POST /export | 相同资料和参数，额外提交 revision 与可选的 reviews、collaboration 文件 | 基础四表 XLSX。有补证记录时另附三表。重新解析、计算和检查复核索引，文件或参数变化返回 409 |

例如在已启动的本机后端运行以下命令。门槛与控制金额传入人民币元，**JSON 响应中金额均为整数分**。案例 0 的借方和贷方总额均为 200000 分，两张凭证的 difference 分别为 20000 和 -20000 分。

```sh
curl -H "X-Audit: 1" -F example=0 -F threshold=1200 -F sourceRows=4 http://127.0.0.1:8732/api/journal/check
```

reviews 文件为 UTF-8 JSON 对象，例如 `{"J0002":{"status":"需补证","note":"核对首表第 2 行与银行回单"}}`。键为当前结果返回的凭证索引，状态可选「已解释」「需补证」「确认差异」，依据 1 至 300 字。未复核的凭证不传。revision 用于发现误用旧结果，不是身份认证或签名。上传文件上限 20 MB，复核和协作文件合计上限 8 MB。首表限制、分组口径与证据要求见[操作指南](usage.md)。

`collaboration` 是可选的 JSON 文件，包含 digest、revision 和 1–1000 条 events。每项为 voucher、refs、before、after、source、intent、at（客户端毫秒）、manual（该凭证的人工修改次数）和可选 undo（从 1 开始的原记录号）。单条清单 1–300 字，撤销可恢复空值。按操作顺序核对改前、改后、命中规则和本凭证的 citationRefs，先前版本、其他凭证、无效撤销及多余字段均拒绝。导出根据轨迹重建清单，不能改变 reviews。详见[格式与校验](../backend/journal/trace.py)。

## 银行对账

`/api/reconcile` 供独立工作台 `/?reconcile=1` 使用。POST 通过 multipart/form-data 提交，带请求头 `X-Audit: 1`，不建立 Cookie 会话。工作台只把用户选定的资料发送给当前站点，不连接银行或外部模型。

| 方法和路径 | 输入 | 输出 |
| --- | --- | --- |
| GET /info | 无 | 版本、初筛类别和内置案例 |
| GET /template | side 为 bank 或 book，可选 example，默认 0 | 相应一侧的示例模板 |
| POST /check | 银行文件 bank 和账面文件 book，或一个内置 example 编号。days 为相差自然日上限，0 至 31，默认 3 | sources、revision、days、bank 与 book 数组 |
| POST /combinations | 相同原件、days、revision、已选单笔的 anchor 索引及可选 decisions 文件 | 可配的拆合候选、可用笔数和搜索上限 |
| POST /export | 相同原件、days、revision 及可选的 decisions 文件 | 核对概览、分户核对、配对明细、分配明细、银行流水、账面收付六表 XLSX |

每份 XLSX 首表上限 20 MB、5,000 行、80 列。必填银行账号、收入金额、支出金额和日期列，银行专用「交易日期」，账面专用「记账日期」。银行账号、流水号、凭证号用文本保留原标识。可选币种、对方户名、摘要，币种存在时必须为人民币。两表均以企业为视角，一侧填正数，另一侧为零或空。文件中金额为元，响应的 amount 为有符号整数分，收入正、支出负。

```sh
curl -H "X-Audit: 1" -F example=0 -F days=3 http://127.0.0.1:8732/api/reconcile/check
```

每行 id 由银行 B 或账面 L 加首表行号组成。kind 与 reason 描述初筛，count 为窗口内同账户同向等额的对侧笔数，sameRef 为同账户同号对侧笔数，不扣除人工配对。preview 提供至多六个索引及名称相似度 score，缺户名时为 null。limited 表示预览受限，客户端可从完整的对侧明细查找。初筛、相似度及编号均不表示已确认。

decisions 为 UTF-8 JSON 文件，最多 20 MB。pairs 中每对包含银行与账面索引及复核依据，notes 按任一侧索引写原行备注，每条文字均为 1 至 240 字。示例使用内置案例 0。

```json
{"pairs":[{"bank":"B0002","book":"L0002","note":"已核对模拟回单及次日入账凭证"}],"notes":{"B0004":"请核查模拟手续费的入账期间"}}
```

导出时重新读取两份原表和日期窗口，校验版本及索引，不接受调用方传入的金额或结论。改变原件或窗口会返回 409。跨账号、反向、不等额、日期超窗、重复使用原行或无效复核记录均返回 422。revision 用于检测资料变化，不提供身份认证。组件来源和许可见[第三方说明](../backend/reconcile/NOTICE.md)。

### 拆合复核

BANK-2 兼容一对一的原行写法，旧版本的 revision 需要重新核对。用 example=3 和 days=3 调用 /check 后，将响应的 revision 原样传回 /combinations 或 /export。两种操作均从原件重算并验证全部已确认组。组合查询不会写入或占用原行。

- anchor 取尚未确认的 B 或 L 索引。对侧必须同账号、同方向，逐笔与 anchor 的日期差不超过 days，单笔金额小于 anchor，且未被占用。
- 返回的 groups 各项是对侧 2 至 4 个不同原行索引的数组。每组按分加总精确等于 anchor。eligible 表示符合条件的原行总数，eligibleIds 提供手动选择所需的完整可用索引，searched 表示实际纳入搜索的行数，visited 是访问次数，collected 是截至停止时收集的组合数。
- limits 给出 parts、pool、nodes、collect 和 results 上限。cutoffs 非空表示受限，pool、nodes、collect、results 分别对应只取前 60 行、访问 60,000 次、收集 2,000 组、只显示前 10 组。即使为空，也只涵盖 2 至 4 笔的合规组合。
- 模拟 B0002 返回 [["L0002","L0003"]]。配对的一侧使用单个字符串，另一侧可以使用索引数组。可以人工复核不在推荐内的组，服务器仍逐笔检查原件。拆合组不得多对多、混用方向、部分分配、重复用行或遗漏依据。

```json
{
  "pairs": [
    {"bank": "B0002", "book": ["L0002", "L0003"], "note": "模拟回单与两笔设备凭证相符"},
    {"bank": ["B0004", "B0003"], "book": "L0004", "note": "两笔分次到账与模拟收款汇总相符"}
  ],
  "notes": {"L0006": "同额附件待核"}
}
```

配对明细每组一行，分配明细每条银行与账面的联系一行，只列此次分配金额。整组撤销时从 pairs 中移除一组即可，原行备注独立保存。

## 本机协作

- `GET /api/assistant/status` 仅返回 local、configured、model 三项。configured 只表示本机进程持有符合基本格式的配置，不代表余额或供应商认证成功。
- `POST /api/assistant/propose` 限 4 KiB。要求回环客户端、回环 Host、同源浏览器标识、Origin、X-Audit 和单次 consent。开发入口可通过本机 Next 代理使用。禁止在请求中提供地址、密钥、工具或原件。复用站点限流与每日预算，禁止同时发起多条供应商请求。请求编号为 32 位小写十六进制随机值，同一进程中 20 分钟内不可复用。
- 以下是合成请求的字段示意。context.question 限 1 至 240 字符。previous 可省略，仅表示上轮意图。默认 refs 为空数组且不带 signal。选中分享时至多三条索引。bank 首项为当前行，其余来自对侧，signal 为银行线索代号或 confirmed。carbon 可选报告 E00001–E30000、台账 T0002–T5001，类别限 monthly、narrative、disclosure、consumption、factor。缺月只能分享问题，不附索引和类别。journal 的原行用 R0002–R5001，类别为 balance、sameUser、duplicate、weekend、large、clear 或 multipleFlags。动作和引用按工作台校验。

```json
{"consent":true,"request_id":"abcdef0123456789abcdef0123456789","context":{"workspace":"bank","question":"请检查手续费","refs":["B0003","L0003"],"signal":"conflict"}}
```

结果仅含 action、refs、model 和 tokens。动作见 [Action 定义](../backend/assistant/api.py)，引用限原顺序。服务无权保存工作台变更。客户端对既有证据重新计算并生成预览。未授权返回 403，配置、重复或并发问题返回 409，参数不合格返回 422，供应商故障与无效建议返回 502，预算异常返回 503，超时返回 504。错误不包含供应商原文、输入或凭据。

## 原表静态核查

POST /api/workbook/check 与 /api/workbook/export 使用 multipart 和 X-Audit 值 1。workbook 为原始 XLSX。前者返回 name、digest、version、revision、sheets、links、items 和 boundary，真实行列从 1 计数。links 只表示常见外部数据部件存在。后者要求相同原件及 revision，可附 reviews JSON 文件，按线索 id 记录 status（需补证、已解释、确认差异、已复核）、note（1–300 字）和可选 owner（最多 40 字）。导出时重查原件，版本不符返回 409，未匹配的记录返回 422。无会话存储。

单份 20 MB，解压 60 MB，最多 1,000 个 ZIP 部件、40 张普通工作表、20 万个单元格、3 万个公式，公式总长 200 万字符、单条最多 8,192 字符，最多 2,000 条线索。元数据、嵌套扫描和结构深度亦有上限。超限停止并提示。复核文件最多 4 MB。支持常规 OOXML XLSX，宏、图表专页及受密码保护的工作簿不在支持范围。
