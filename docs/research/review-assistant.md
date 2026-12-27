# 将自然语言反馈接入审迹的复核流程

核对日期为 2026 年 12 月 27 日。原有 [108 个审计项目](audit-projects.md) 以核查需求和计算方法为主。这里补看六个项目的财务数据结构、证据选择、交互与审批源码。上游链接均指向固定提交，可独立查看实现及许可。

## 从一笔银行差额开始

从首页进入「银行对账」，选择「同号差额与双向未达」，选中 B0003 后打开「审迹助手」。银行支出 3,160 元，账面 L0003 支出 3,190 元。两笔同号，按各自绝对值计算的银行减账面为 −30.00 元。仅凭差额无法认定原因。

| 反馈 | 可核实的响应 | 谁决定改变工作台 |
| --- | --- | --- |
| 为什么是这个结果 | 本地把金额、方向和两条原行索引组装成说明。点击索引回到原表行 | 只定位和解释 |
| 银行会不会另收了费 | 起草复核回单、扣费清单和记账凭证的建议。仍需核实是否真实发生 | 审计人员看改前内容、编辑改后文本，再确认保存 |
| 再短一点 | 按上一轮检查方向生成精简文字，保留已有手工备注 | 可以继续编辑、放弃或保存 |
| 这一版不好看 | 预览字号、行距、列表与证据的宽度比例。支持紧凑、舒展、证据优先或均衡 | 确认后只改变本页视图，允许撤销 |
| 直接修改金额 | 提醒回原工作流程核实。没有改原件或自动配对的接口 | 不执行 |

## 源码对照

| 上游与许可 | 核对过的源码 | 可借鉴的处理 | 审迹中的选择 |
| --- | --- | --- | --- |
| [danny-avila/LibreChat · 7e4744a7](https://github.com/danny-avila/LibreChat/blob/7e4744a7e44ca47492ee78a00e381cfd920ab1e7/LICENSE) · MIT | [候选筛选](https://github.com/danny-avila/LibreChat/blob/7e4744a7e44ca47492ee78a00e381cfd920ab1e7/packages/api/src/files/citations.ts)、[测试](https://github.com/danny-avila/LibreChat/blob/7e4744a7e44ca47492ee78a00e381cfd920ab1e7/packages/api/src/files/citations.spec.ts)、[审批状态](https://github.com/danny-avila/LibreChat/blob/7e4744a7e44ca47492ee78a00e381cfd920ab1e7/packages/api/src/stream/ApprovalLifecycle.ts) | 按来源和相关度限制证据，再把相同标识用于模型和页面。审批状态要处理过期和重复点击 | 移植筛选与测试。限定当前案例，单项批准，确认过的动作不能因再次点击重复写入 |
| [OpenBB-finance/OpenBB · 97d575ea](https://github.com/OpenBB-finance/OpenBB/blob/97d575ea360144bafb71e986040f27f9df5d6cef/LICENSE) · Apache-2.0 | [Fetcher](https://github.com/OpenBB-finance/OpenBB/blob/97d575ea360144bafb71e986040f27f9df5d6cef/openbb_platform/core/openbb_core/provider/abstract/fetcher.py)、[OBBject](https://github.com/OpenBB-finance/OpenBB/blob/97d575ea360144bafb71e986040f27f9df5d6cef/openbb_platform/core/openbb_core/app/model/obbject.py) | 把输入规范化、数据取得和转换分开，结果带提供方及警告 | 把来源与使用量和操作正文分开。原账计算留在审迹，不让模型猜测金额 |
| [vercel/ai · cbbaade3](https://github.com/vercel/ai/blob/cbbaade3bf01d955ea1ec6cc46160cfe240af0df/LICENSE) · Apache-2.0 | [收集批准](https://github.com/vercel/ai/blob/cbbaade3bf01d955ea1ec6cc46160cfe240af0df/packages/ai/src/generate-text/collect-tool-approvals.ts)、[再次校验](https://github.com/vercel/ai/blob/cbbaade3bf01d955ea1ec6cc46160cfe240af0df/packages/ai/src/generate-text/validate-tool-approvals.ts) | 批准请求要和原工具调用绑定，执行前再次核对参数、策略与签名 | 只允许本地枚举动作，保存前再核对资料版本和改前内容。未开放通用远程工具执行 |
| [assistant-ui/assistant-ui · 8c4db97f](https://github.com/assistant-ui/assistant-ui/blob/8c4db97fc4c18bfaf504df58ffd02668522a8a89/LICENSE) · MIT | [审批实例](https://github.com/assistant-ui/assistant-ui/blob/8c4db97fc4c18bfaf504df58ffd02668522a8a89/examples/recipe-tool-approval/app/api/chat/route.ts)、[交互适配](https://github.com/assistant-ui/assistant-ui/blob/8c4db97fc4c18bfaf504df58ffd02668522a8a89/packages/react-ag-ui/src/runtime/adapter/tool-approval.ts) | 区分只读查询与需审批操作。流生命周期结束或取消时需区分未决与已处理状态 | 发送许可和修改许可分两步。切换或关闭时停止等待，丢弃迟到结果 |
| [pydantic/pydantic-ai · 4d81a9c2](https://github.com/pydantic/pydantic-ai/blob/4d81a9c27e31ff48037cf78c0077e225a358781b/LICENSE) · MIT | [审批封装](https://github.com/pydantic/pydantic-ai/blob/4d81a9c27e31ff48037cf78c0077e225a358781b/pydantic_ai_slim/pydantic_ai/toolsets/approval_required.py)、[延迟工具](https://github.com/pydantic/pydantic-ai/blob/4d81a9c27e31ff48037cf78c0077e225a358781b/pydantic_ai_slim/pydantic_ai/_deferred.py) | 区分提问、等待人工批准及外部工具，批准按调用标识对应 | 把澄清、解释和写入建议分开。校验枚举、长度和引用，禁止模型返回批准标记 |
| [langchain-ai/langgraph · 2d0dc8c6](https://github.com/langchain-ai/langgraph/blob/2d0dc8c66c5b11e74e58dbe7fa01a09b28158d26/LICENSE) · MIT | [interrupt](https://github.com/langchain-ai/langgraph/blob/2d0dc8c66c5b11e74e58dbe7fa01a09b28158d26/libs/langgraph/langgraph/types.py)、[状态恢复测试](https://github.com/langchain-ai/langgraph/blob/2d0dc8c66c5b11e74e58dbe7fa01a09b28158d26/libs/langgraph/tests/test_interrupt_state.py) | 中断后恢复要按请求标识匹配，已执行的副作用不能重复 | 本模块只在本页保存建议，防止恢复时重放付费请求。LangGraph 1.3.6 已用于项目其他流程 |

本次将 LibreChat 的按文件分组、相关性排序、单文件上限与总体上限移植到 [citations.ts](../../frontend/shared/assistant/citations.ts)。保留来源对象，增加原行标识去重、稳定排序与非有限分值排除。上游两个文件的 Git 对象前缀为 `38155a5325` 与 `f09960f82c`。移植 [测试](../../frontend/tests/assistant-unit.mjs) 覆盖原始三组意图，并补充同分异行、重复标识和上下文授权。保留 Copyright (c) 2026 LibreChat 和 [MIT 全文](../../frontend/shared/assistant/license.ts)，随页面「数据和开源说明」显示。

其余五个项目作为设计和测试对照，没有搬入它们的服务、样本、密钥或运行依赖。现有项目已有 LangGraph、HTTPX 与 Pydantic。单次选择用既有 HTTPX 和 Pydantic 完成，不启动额外工具循环。Git 文件对象按固定目录树核验，不执行未审查上游仓库的安装或测试脚本。

## 数据流及适用边界

1. **选择证据。** 本机选择的原行排第一，再保留当前对侧候选顺序。每个来源至多两条，总计至多三条。排序权重仅表达当前候选次序。对照超过上限时回工作台查全量，不按样本断言其他行不存在。已确认组按原配对回查。
2. **构造最小上下文。** 默认走本机意图规则。选择 DeepSeek 后先在本机预览当前问题、工作台标识和上一轮动作代号。上次对话全文不发送。附带原行索引和线索类型默认关闭，勾选变化会重置同意。用户输入中仍可能包含敏感信息，长编号与常见密钥样式拦截只能作为辅助。
3. **选择动作。** [DeepSeek 官方调用方式](https://api-docs.deepseek.com/)提供固定的 HTTPS 端点和模型标识。这里用 deepseek-flash，关闭[思考模式](https://api-docs.deepseek.com/guides/thinking_mode/)，限制 160 个输出 token。按 [JSON 输出文档](https://api-docs.deepseek.com/guides/json_mode/)提供例子。只收一个完整的 JSON 对象，动作必须在白名单内，引用与发出的列表逐项一致。空白、截断、重复键、额外字段和工具请求均拒绝。
4. **人工批准。** 客户端复查动作与索引，用本地的分值、金额、规则和原行生成修改预览。模型不能指定任意目标、URL、函数名、代码、HTML 或金额。应用时核对当前版本、原行、配对和改前内容。只允许当前工作台的备注和页面显示操作。原始配对、证据校验和底稿导出仍按原工作台流程执行。
5. **可退回。** 保存和撤销都产生本页记录，含时间、修订标识、序号、动作、证据索引及改前改后值。原行之后若经手工修改，旧记录不覆盖新内容。导出 JSON 供复核，没有防篡改或身份认证能力。底稿仅反映当前已保存内容。换案例或离开页面会结束这次协作，请先下载。
6. **响应与故障。** 对短结构化指令，部分流式 JSON 无法确定有效性。界面给出等待、可停止、错误与重试选择，仅完整校验后才显示建议。取消等待不能收回已发出的数据或费用。按 [官方错误码](https://api-docs.deepseek.com/quick_start/error_codes/)区分认证、余额、限流和超时。失败不自动重试或隐式切换提供方。本机功能始终独立可用。

## 保护与验证

- 个人电脑用隐藏输入启动器。仅后端进程接触 Key，浏览器只读配置状态。受控环境可向本机后端单独注入 DEEPSEEK_API_KEY。提供者地址固定，禁用重定向、环境代理及自动重试。不要在多人服务、共享反向代理或不可信电脑注入私人密钥。回环地址及同源校验不能替代操作系统权限或多用户认证。
- 单进程一次只有一项供应商请求。保留全站限流，使用既有每日调用和预留预算。每个请求标识在本进程 20 分钟内防重，重启即清除。使用量依供应商返回，不等于实际账单。保护思路对照 [OWASP 模型过度授权](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/) 与 [密钥管理指南](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)。
- 回归命令见[使用文档](../usage.md#审迹助手)。模拟供应商只存在于基准脚本和测试进程中，使用临时额度库及进程内传输。覆盖伪造引用、多余字段、重复提交、余额不足、发出前取消、发出后停止等待、人工改动后的旧记录、导出与原行回读。没有以真实企业资料测试，也没有使用个人密钥向供应商发起请求。

## 碳审计意见与证据

[中国注册会计师审计准则第 1131 号应用指南](https://www.cicpa.org.cn/xxfb/tzgg/202304/W020230410260829814511.pdf)提供了工作记录可供他人理解的实务背景。[生态环境部钢铁行业核查材料](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk06/202501/W020250124388843909905.pdf#page=35)说明为何需关注数据缺失与质量控制。[IAASB 的 ISSA 5000 实施指南](https://www.iaasb.org/publications/issa-5000-implementation-guide)是非权威实施材料。这里借鉴证据、判断和复核分开的思路，具体适用准则、重要性、因子和处置仍由项目组判断。

| 复核人提出的问题 | 本机依据和输出 | 复核边界 |
| --- | --- | --- |
| 为什么几个地方都有 516 吨 | 区分报告电量乘报告因子、逐月电量乘对应因子再求和、原填月排放量求和。分别减披露量 | 三个角度可能指向同一差异，不能相加或认定原因 |
| 因子能用吗 | 回看原填因子、适用年度、地域、方法和原始文件。由已执行的核查产生目标 | 来源名称和数值相同不能证明因子适用。版本或口径变更需人工重算 |
| 缺月怎么写 | 独立的待核月份和补件建议。无原行时没有索引 | 停产或零用电需证据，不能直接补零或沿用相邻月 |
| 要把结果改正 | 保留原意见、列出更正建议，用户可编辑或放弃。提交时检查会话、资料摘要、版本和记录序号 | 只更新复核意见。原始证据、规则、关闭状态、金额与结论不受影响 |

复核窗沿用 LibreChat 的引用筛选，按报告片段、台账原行展示最多三条本机证据，依据附表保留该项全部定位。可选 DeepSeek 仅在逐次同意后分类，选择发送的索引不得变更。没有配置仍可全程操作。确认保存走独立本机接口，AI 服务没有写入权限。

[Hermetic 与 DeepAnalyze 的固定源码、授权和改动](../../backend/carbon/NOTICE.md#碳审计意见协作)分别用于数字依据和分组导出。整句校验只对本项模板中的阿拉伯数字、单位、上下文及顺序做匹配。它不能验证文字主张、中文数词、用户原有意见或凭据真伪，可能拒绝正确的改写。新增独立数字请经原人工流程核对。确认和撤销各占一条记录，按序号关联原件摘要与位置。用户下载的文件需自行保管，历史记录不提供数字签名或人员身份认证。

## 总账补证清单和追溯

[中注协《问题解答第 7 号》](https://www.cicpa.org.cn/ztzl1/Professional_standards/xxzztx/zyzz/wtjd/202105/P020210507626111821543.pdf#page=4)把了解流程和控制、测试总体完整性、选取分录、检查和记录分开。第 8–9 页还讨论了非常规科目、经办者、期末调整及不可预见性。审迹现有五种筛查不能替代这些程序。导出条件、期间、其他调整、独立控制数和附件应由项目组核对。不能以未命中判定无风险。

| 线索 | 应核实的问题 | 需要的依据 |
| --- | --- | --- |
| 借贷不平 | 总体看似平衡时，单张是否漏行、取错方向或被另一张抵消 | 原凭证、ERP 导出范围、红字明细及完整分录 |
| 疑似重复 | 两组相同科目金额是否是不同批次或周期业务 | 合同、发票、入库单、付款记录及交易对手 |
| 制审标识相同 | 标识对应哪个账号和实际人员，是否有代理或共享账号 | 账号映射、授权、操作日志和复核轨迹。空标识只表示信息不足 |
| 周末记账 | 是否调休、自动任务或关账安排 | 工作日历、过账时间及批处理日志 |
| 大额 | 绝对金额累计口径和门槛是否适合本次抽查 | 额度、审批权限、金额原件与例外批准 |

**处理过程。** 后端按首表物理行选择最多三个窗口索引，优先保留首个制审标识异常行和借贷两侧。金额与命中条件始终基于全凭证。窗口可回到原行。模型仅在用户逐次确认后分类，不能发起导出或决定复核状态。补证清单与手工意见分栏，人工更新会使旧撤销失效。总账没有多人共享会话，只有当前页面内的修改保护。

**可追查的交接。** 以 [OCEL 2.0 的对象关系](https://www.ocel-standard.org/specification/formats/json/)和 [AgenticHarvest 的 Excel 映射](../../backend/journal/NOTICE.md)组织 Excel 记录。导出时在相同文件、规则和核查范围下重算，逐条检查操作及凭证对应关系。在「证据关系」以记录号关联「协作追溯」，以凭证索引回查「原表分录」。target 表示本次读取的工作簿，subject 表示凭证，reads 表示窗口引用的行，writes 只指独立的补证清单。对象标识可跨同一文件的多次操作核对，清单标识还包含核查版本。导出为普通 Excel 数据表，适合筛选或通过 Power Query 连接。

这些记录只反映当前页面上用户提交的动作，不能还原 ERP 的真实操作、认证操作者或证明读过某份凭据。客户端时间戳和来源没有签名。上游标为 Alpha，保留必要映射和测试，未安装 REST、MCP、工作簿写入、宏运行或过程挖掘服务。
