# 从审计程序到可复核的工作底稿

2026 年 12 月 27 日 · [项目索引](audit-projects.md) · [月度核查操作](../usage.md#外购电力月度核查) · [银行协作的数据边界](review-assistant.md)

**先解决三个具体问题。** 资料是否覆盖了准备核对的总体，计算能否由其他人重做，复核人能否从一个结果找到原件、判断和待办。以外购电力为例，报告给出全年总量，供电结算单按月开具，因子在另一个文件中列示。如果只算出一个差额，复核人还得自己判断漏了哪月、用了哪个版本、应向谁要什么资料。审迹据此增加逐月核查和来源回查。

本文依据公开准则与指南、软件厂商文档、事务所公开产品说明以及固定版本源码。下表是据此设计的工作示例，无访谈、客户数据或节约工时估计。审计人员须按业务约定、适用制度和报告期间核实具体要求。

## 1　审计人员怎样使用资料

| 业务、输入和工具 | 核查目的与操作 | 留下的证据与输出 | 审迹能力及判断边界 |
| --- | --- | --- | --- |
| 取数与整理。ERP 导出、Excel、Power Query | 先记录账套、期间、币种、过滤条件、来源文件与原表行。核对同目录各期文件的列名和单位，用样例文件试变换，再核对合并前后行数、总额、转换错误和空值。账号、凭证号按文本保留前导零。 | 原始导出、查询步骤、异常行和调整前后控制数。保留含公式原件，另制值表。 | 可在资料暂存中按文件摘要取用同一版本。工作台读取规定的首表，不自动知道漏导的分支、隐藏内容的业务含义或 Power Query 过滤条件。 |
| 财务报表审计。SAP 等总账、试算平衡表、凭证及附件 | 明确数据来自哪套账和哪个分类账，区分全部行、未清项和已清项。先与总账控制数核对，再按主体、年度和凭证分组，检查借贷、重复和异常日期。 | 导出条件、总体勾稽、异常凭证清单、原行、合同或发票、审批记录及异常解释。 | 已有四表总账底稿和按凭证核查。只取未清项无法代表全年分录。异常日期、整额或手工凭证可帮助选样，不能单项定性。 |
| 货币资金。银行流水、日记账、调节表、回单和期后流水 | 先核账号与方向，再按流水号、金额、日期查两侧差额、拆合及未达。查对期后结清，必要时扩大范围。 | 两份原件、每笔分配、未分配余额、调节项目账龄和后续凭证。 | 已有双向对账、拆合候选和人工确认。自动匹配不能证明账户齐全，也不能代替银行直接回函。 |
| 银行函证。账户清单、函证范围、授权与回函 | 核对银行信息、范围和时点，由注册会计师控制发出和回收，评估回复来源，处理差异和未回函，判断是否需要替代程序。 | 发函和收函轨迹、银行回复、差异核实记录、补充程序及结论。 | 可整理对账差额和追问清单。审迹不联系银行，不模拟回函，不把企业提供的截图认证为独立外部证据。 |
| 内部控制。合同、付款申请、审批、收货、验收、入账和付款记录 | 按合同与付款节点从审批顺查付款，也从付款逆查授权。对照授权额度、职责分离、时间顺序和分拆支付。 | 事件来源、原始时点及其时区、角色、审批依据、例外清单和复核意见。 | 现有合同付款工作台核对条款与台账。缺审批日志时不能断定未审批。审迹操作日志只能解释软件内动作，不能当作企业内控执行的证据。 |
| 审计抽样。已核对的总体与抽样单元 | 区分逐项测试、特定项目选取与审计抽样。记录认定、风险、总体定义、预期与可容忍偏差或错报，再设计抽样并评价结果。 | 总体快照、分层与剔除理由、选样规则、可重复的样本号、例外及追加程序。 | 当前异常筛选用于特定项目选取。未按合适方法抽样，不据命中率推断总体错报率。样本量和推断方式由具备资格的人员决定。 |
| 碳披露。ESG 报告、月台账、计量记录、结算单、因子发布文件和属性凭证 | 确认组织边界、期间、地点法或市场法、单位和因子适用条件。分月核查漏报、重复、量价口径、结算跨月、来源和披露精度。 | 逐月资格表、因子出处、报告页、台账行、复算公式、差额分解与补证清单。 | 本轮落地外购电力月度核查。多个计量点须先保留明细并勾稽成月表。当前不证明电表校准、产权、环境属性唯一性或企业整体遵循情况。 |
| 底稿、分级复核与报告。Excel、Word、PDF、复核包 | 由另一位复核人按底稿重做重点测试，记录编制与复核人员、时点、范围、不同解释及结论依据，追踪到关闭。 | 同版本原件、计算和来源索引，送审稿、已签发稿与变更记录分开保存。 | 审迹提供版本、证据跳转和人工记录。导出后自行编辑不会回写会话。输入姓名不构成身份认证，团队仍需执行独立复核、签发和归档制度。 |

### 怎样核实上述做法

- [中国注册会计师审计准则第 1301 号应用指南](https://cicpa.org.cn/xxfb/tzgg/202304/W020230410260829897530.pdf)讨论证据的充分性、适当性与信息来源。[第 1131 号应用指南](https://www.cicpa.org.cn/xxfb/tzgg/202304/W020230410260829814511.pdf)讨论及时记录和复核。[第 1314 号应用指南](https://www.cicpa.org.cn/xxfb/tzgg/202304/W020230410260829928436.pdf)区分抽样单元、风险和选样方法。三者分别解释为何要保留总体、原件和审计判断。
- [银行函证工作操作指引通知](https://bgt.mof.gov.cn/zhuantilanmu/rdwyh/czyw/202402/t20240206_3928340.htm)和[附件](https://bgt.mof.gov.cn/zhuantilanmu/rdwyh/czyw/202402/P020240206317911661288.pdf)用于核对函证流程。[审计署关于内部审计工作的规定](https://www.audit.gov.cn/gdnps/files/c10178081/10337431.pdf)和[第 2104 号内部审计具体准则](https://www.ciia.com.cn/sjc/cndetail.html?id=35594)分别提供职责与分级复核参考。财务审计、内部审计和可持续信息鉴证各有适用条件。
- Microsoft 说明了如何在 Power Query 中[选择文件夹](https://learn.microsoft.com/zh-cn/power-query/connectors/folder)、[按样例合并文件](https://learn.microsoft.com/zh-cn/power-query/combine-files-overview)与[控制类型转换](https://learn.microsoft.com/zh-cn/power-query/data-types)。[SAP 总账行项目显示](https://help.sap.com/docs/SAP_S4HANA_CLOUD/93bd0b1e72ca4cbcbfb942d4497529f7/2644f77560c44495ae2ba2323ba71aae.html)说明可选的行项目范围。[EY Helix](https://www.ey.com/en_uk/services/audit/technology/helix)展示在审计流程中使用数据分析的做法。这里借鉴取数、分析和复核之间的衔接，未安装这些商业产品，也未验证专有直连接口。

## 2　外购电力的工作底稿如何重做

选择教学案例「排放数据差异」。1 月台账第 2 行为 820,000 kWh，因子 0.5366 kgCO₂e/kWh。两者相乘并除以 1,000 得 440.012 tCO₂e，与月披露值一致。全年台账电量 10,000,000 kWh，对应 5,366 tCO₂e，报告披露 4,850 tCO₂e，相差 516 tCO₂e。报告自行复算、台账复算、月度披露汇总都可能指出这一个差额。**三条线索关联同一披露额，不能合并成 1,548 吨错报。** 需追问调整分录、绿电处理、统计边界和取数版本，保留支持及反驳解释的资料。

另一份测试按逆序插入当年月表、留出物理空行，再放入 349 行其他年度记录。工作台只纳入本年 11 行。2 月缺整月，4 月核算方法不同，1 月因子为零，3 月缺电量，5 月独立来源缺适用年度，6 月适用年度为上年。剩余 6 个月可复算，其中 7 月缺披露，能逐月对比 5 个月。8 月明确填零电量，复算为零。由此可见，复算与披露比较需要不同层次的资料。这份测试未对缺口插值或生成全年台账排放。

| 复核动作 | 位置 | 可验证的依据 |
| --- | --- | --- |
| 检查原件未换 | 第 01 表 | 两个文件的 SHA-256、报告年度、方法、版本。摘要只能识别内容。 |
| 从异常追溯 | 第 07 表 → 第 05 表 | 逐月行动与内部跳转。无原行的缺月保留空位。 |
| 重做计算 | 第 05 表 | C 列电量、E 列因子及批注、F 列月披露、G 列公式、H 列差额。Excel 浮点数可能与高精度计算在末位有差异。 |
| 核对来源 | 第 05 表 M 列和 Q 列 → 第 09 表 | EF 为本版本因子来源编号，L 为台账原行，E 为报告文本片段。文字标签相符时可以回查页码。未匹配时保留台账或计划来源说明，不虚构页码。 |
| 留下处理过程 | 第 08 表及版本复核包 | 已记录的解释、整改、负责人和意见。后续追加资料需核实新旧版本可比再决定是否关闭。 |

**适用口径。** [生态环境部、国家统计局关于 2023 年电力二氧化碳排放因子的公告](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk01/202512/t20251231_1139517.html)和[官方答问](https://www.mee.gov.cn/ywdt/zbft/202601/t20260105_1139911.shtml)区分地域平均、不含市场化非化石能源电量的全国平均、全国化石能源电力因子。对于市场化交易，先查交易、实际结算、可追溯的属性凭证和剩余电量。不能把部分绿电对应的条件延伸到全部用电，也不能把 kgCO₂ 的数字自动标成 kgCO₂e 或全生命周期因子。此处的 0.5366 是教学设定，不用作任何企业的推荐值。

[GHG Protocol Scope 2 Guidance](https://ghgprotocol.org/scope-2-guidance)可用于了解地点法、市场法及合同工具的质量要求。[IAASB 的 ISSA 5000 实施资料](https://www.iaasb.org/consultations-projects/issa-5000-adoption-and-implementation)提供鉴证流程参考。承接业务前需核对适用制度、报告期和行业规则。当前工具按自然年和人工确认的适用年度作一致性筛查。不同统计年度的因子如有适用依据，应记录依据并由人员确认。软件不会判定因子法律效力或签发保证意见。

## 3　哪些开源实现值得移植

核对 GitHub 固定提交、源文件、许可、依赖声明及能找到的测试。以下链接可定位到具体实现。未在审迹运行整套第三方产品或其完整测试集。许可描述限于所选源码，依赖项、数据库、模型权重、样本和商标须另行核查。

### 已落地的两处复用

- **OfinTech/ofinTech-Desk v1.6.0** · Apache-2.0 · [许可](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/LICENSE)、[NOTICE](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/NOTICE)。[来源簿](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/files/evidence.py#L47-L63)按来源分配编号，[Excel 渲染](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/files/xlsx.py)把来源写入批注与索引，[Word 渲染](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/files/docx.py)可以做内部链接与书签。[导出测试](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/tests/test_files.py#L125-L183)覆盖回查与缺失引用。审迹移植前两项，使用现有 XlsxWriter，键包含来源名称、适用年、来源位置、年度位置，按月排序后分配 EF 编号。表内跳转仅指向预定义表和行，外部 URL 和文本公式自动识别关闭。Word 当前输出来源编号和摘要，未移植编辑器或书签。
- **Green Software Foundation Impact Framework 1.2.0** · [MIT](https://github.com/Green-Software-Foundation/if/blob/cf6f3c0cb000b11b0cbdf5f9c262b0cffa639a71/LICENSE)。[Multiply](https://github.com/Green-Software-Foundation/if/blob/cf6f3c0cb000b11b0cbdf5f9c262b0cffa639a71/src/if-run/builtins/multiply/index.ts)和[用例](https://github.com/Green-Software-Foundation/if/blob/cf6f3c0cb000b11b0cbdf5f9c262b0cffa639a71/src/__tests__/if-run/builtins/multiply.test.ts)按行读入参数、保留原字段、追加计算结果。审迹用 Python Decimal 移植核心操作，固定电量和排放因子两项，计算前检查非负、缺失、口径和依据。保留原始字段和原行，无动态表达式或插件执行。上游乘法不决定审计证据是否充分。
- 本地对应[月度判断](../../backend/carbon/monthly.py)、[底稿生成](../../backend/carbon/output.py)、[归属与完整许可](../../backend/carbon/NOTICE.md)、[合成用例](../../backend/tests/test_monthly.py)及[真实入口测试](../../frontend/tests/months.mjs)。[I01 与 I08](audit-projects.md#i-环境披露与排放复算)还分别涉及范围二汇总和计算负载估计。后者没有企业结算资料，不能用来填补缺月。

### 后续移植的取舍

| 项目与许可 | 查看的代码和用例 | 业务适配与风险 |
| --- | --- | --- |
| petehottelet/spreadsheet-auditor · [MIT](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/LICENSE) | [公式解析](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/spreadsheet_auditor/formula_parser.py)、[漏项和小计](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/spreadsheet_auditor/range_checks.py#L247-L396)、[精度用例](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/tests/test_precision.py)、[发现标识测试](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/tests/test_finding_identity.py) | 使用 openpyxl 看原公式和单元格坐标。先试 #28，只读提示引用、漏加、小计和单元格定位。工作簿可能保留过期缓存，不能执行宏、外链或将缓存作为本次复算。 |
| achalp/hermetic · [MIT](https://github.com/achalp/hermetic/blob/c3e03910096cdda32e52f103aa1bc06bc91db0bc/LICENSE) | [上下文解析](https://github.com/achalp/hermetic/blob/c3e03910096cdda32e52f103aa1bc06bc91db0bc/src/lib/manifest/question-context.ts)、[上下文用例](https://github.com/achalp/hermetic/blob/c3e03910096cdda32e52f103aa1bc06bc91db0bc/src/lib/manifest/__tests__/question-context.test.ts)、[数值核对](https://github.com/achalp/hermetic/blob/c3e03910096cdda32e52f103aa1bc06bc91db0bc/src/lib/pipeline/grounding.ts)、[核对用例](https://github.com/achalp/hermetic/blob/c3e03910096cdda32e52f103aa1bc06bc91db0bc/src/lib/pipeline/__tests__/grounding.test.ts) | 根据已授权的实体编号在服务端恢复允许的数据，检查回答中数字的计算依据。#25 优先复用校验逻辑。通用叙述允许的数量级换算与 1.5% 相对误差可能吞掉审计差异，需改为逐项核对符号、单位、期间和精度。不引入远程地址或通用 SQL 执行。 |
| IBM/agenticharvest · [Apache-2.0](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/LICENSE) · [NOTICE](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/NOTICE) | [Excel 事件与对象](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/src/agenticharvest/domains/excel/ocel.py)、[SQLite 映射](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/src/agenticharvest/domains/sqlite/ocel.py)、[测试](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/tests/domains/excel/test_ocel.py)，以及 [REST](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/src/agenticharvest/gateway/channels/rest/app.py)、[MCP](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/src/agenticharvest/gateway/channels/mcp/server.py) | [总账协作](review-assistant.md#总账补证清单和追溯)已使用对象与角色关联，仅记录人工确认或撤销的补证清单，不能据此认证人员。上游[明确提示](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/README.md#L713)通道缺少认证。暂不接通用网关、本机 Excel 写入、宏或数据库命令。业务事件与软件事件分开标记。 |
| ruc-datalab/DeepAnalyze · [MIT 代码](https://github.com/ruc-datalab/DeepAnalyze/blob/afc697a11675c59683b9f6596c3ab3b3d661182a/LICENSE) | [流式会话](https://github.com/ruc-datalab/DeepAnalyze/blob/afc697a11675c59683b9f6596c3ab3b3d661182a/API/chat_api.py)、[报告分段](https://github.com/ruc-datalab/DeepAnalyze/blob/afc697a11675c59683b9f6596c3ab3b3d661182a/API/utils.py#L254-L338)、[报告生成](https://github.com/ruc-datalab/DeepAnalyze/blob/afc697a11675c59683b9f6596c3ab3b3d661182a/API/utils.py#L412-L470)、[请求示例](https://github.com/ruc-datalab/DeepAnalyze/blob/afc697a11675c59683b9f6596c3ab3b3d661182a/API/example/exampleRequest.py) | 可参考先整理有来源的正文、再附记录的方法，把已确认的补证动作与内部分析区分开。示例请求只说明协议。上游[独立子进程和超时](https://github.com/ruc-datalab/DeepAnalyze/blob/afc697a11675c59683b9f6596c3ab3b3d661182a/API/utils.py#L130-L169)无法单独提供文件、网络、凭据隔离。审迹不运行模型生成的 Python，不引入 vLLM 或权重。 |

### 对话在审计流程里的位置

[OfinTech 财务工具](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/agent/finance_tools.py)把折旧、税额、还款与多解分析交给确定性函数。[边界测试](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/tests/test_finance_edge_cases.py)说明需要单独处理无解等情况。[供应商目录](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/llm/catalog.py#L37-L38)登记 DeepSeek，[兼容层](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/llm/openai_compat.py)读取流式响应并区分上游、传输和响应不完整错误。[审批代码](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/approvals.py)及[测试](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/tests/test_approvals_and_audit.py)把授权和请求参数、范围、有效期关联，执行前再检查。

审迹在[银行对账协作](review-assistant.md)已验证可选模型可以只选动作，证据和数值由本地程序解析。[碳审计协作](review-assistant.md#碳审计意见与证据)已按发现、月份和版本限制上下文。先显示即将发送的有限内容，人工确认后再发送。界面可逐步显示进度，但只有通过结构校验且能关联本地证据的完整建议才可预览。修改建议还要再次人工确认，记录确认及撤销，版本变化后重新核对。网络错误、无密钥或用户拒绝时继续离线工作。不能由模型填写源数据、金额、因子、规则或关闭意见。

## 4　重复验证

在根目录使用已经安装依赖的项目环境，启动本地工作台。以下测试使用合成资料，输出留在被忽略的测试目录中。

- 后端运行 `.venv/bin/python -m pytest -q backend/tests/test_carbon.py backend/tests/test_monthly.py`。覆盖无表、不同来源、来源冲突、停用程序、零值、真实原行、跨年、公式批注和复核包恢复。
- 浏览器运行 `npm --prefix frontend run test:months`。通过首页真实入口上传、执行、筛选、跳转、下载并回读 XLSX、Word、PDF，检查两个桌面尺寸和文件摘要。另有 `npm --prefix frontend run test:e2e` 全工作台回归。Windows 命令见[评测指南](../evaluation.md)。
- 测试没有外部函证、真实企业或真实模型调用，未验证原生 Excel、Word 或监管报送接口。请勿将合成测试结果表述为真实审计准确率。
