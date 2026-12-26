# 后端接口与数据流

## 碳模块接口与评测

API 前缀 /api/carbon。POST upload 接收 report 和可选 ledger，demo/0 至 demo/2 可直接运行案例。GET current、info、original、template 分别获取会话、知识库与评测、原件和模板。POST extract、plan、check、review、recheck、export、restore 对应声明提取、计划、检查、复核、更新资料、导出、恢复。DELETE current 清除碳审计会话。后续写请求带 X-Audit: 1 和 X-Case，复用 HttpOnly 会话 Cookie。碳审计使用独立会话，保留期两小时，默认最多六个并存项目。部署时保持单进程。

执行核查后，GET rules 返回当前 rules、defaults、version 和 ruleVersion。POST rules 提交 rules、version 和 ruleVersion，版本冲突返回 409。仅允许修改九类规则的 weight 和 terms。GET statements 的 sections 按章节和风险等级汇总全部声明。POST export 的 kind 可选 xlsx、pdf、docx 或 zip。加密复核包格式 3 保存规则、历史配置与人工判断，仍可恢复格式 2。

## 付款核查接口

Next.js 静态前端使用 Tailwind、ECharts、PDF.js。FastAPI 处理上传和导出。PyMuPDF 读取条款与坐标，openpyxl 读取原始行，XlsxWriter 写底稿。BM25、向量与 RRF 融合后按金额和触发词重排，供脱敏预览及可选 LangGraph 工作流使用。规则草稿直接解析全文。仅启用模型时执行首轮六片段提取、结构校验、引文比对和最多一次扩展到十二片段的重试。模型不负责金额判断。

- POST /api/sample/{0,1,2} 或 /api/upload 建立会话，上传字段为 contract、ledger。请求头 X-Audit 为 1。
- GET /api/pdf?id=案例编号 读取原文，GET /api/template 下载模板，GET /api/info 读取已保存评测。
- 后续 POST 请求带 X-Case 案例编号和会话 Cookie。/api/extract 只接受确认的片段及删减遮挡。/api/check 提交修订后的计划并生成结果版本。/api/export 接收 rev 和 reviews 生成底稿。DELETE /api/current 删除当前会话。
- 本地默认可用哈希向量和内存检索。安装 fastembed 并设置 LOCAL_ENCODER=BAAI/bge-small-zh-v1.5 可使用 CPU 中文向量。初次需联网获取模型。本机启动脚本检测到已有模型和包会选择离线方式。设置 DATABASE_URL 后使用 pgvector 临时表做向量排序，事务结束即删除。

## 总账凭证核查

前端从 `/?journal=1` 进入，接口前缀 `/api/journal`。POST 使用 multipart/form-data 和请求头 `X-Audit: 1`，无需使用碳审计与付款模块的 Cookie。核查和导出分别处理本次上传。服务端不建立总账会话，不调用外部模型，仅缓存内置的模拟模板。

| 方法和路径 | 参数 | 输出 |
| --- | --- | --- |
| GET /info | 无 | 规则版本、名称、方法、后续程序、模板列和案例名称 |
| GET /template | 可选 example 取 0、1 或 2，默认 0 | 带示例数据的序时账 XLSX |
| POST /check | 文件 ledger 或编号 example 二选一。可选 threshold、sourceRows、sourceDebit、sourceCredit | 原件摘要 digest、版本指纹 revision、实际列名 columns、控制数 controls、总体 totals、命中数 counts、重复组 groups、逐凭证 entries 及原行 lines |
| POST /export | 相同资料和参数，额外提交 revision 与可选的 reviews 文件 | 四表 XLSX。重新解析、计算和检查复核索引，文件或参数变化返回 409 |

例如在已启动的本机后端运行以下命令。门槛与控制金额传入人民币元，**JSON 响应中金额均为整数分**。案例 0 的借方和贷方总额均为 200000 分，两张凭证的 difference 分别为 20000 和 -20000 分。

```sh
curl -H "X-Audit: 1" -F example=0 -F threshold=1200 -F sourceRows=4 http://127.0.0.1:8732/api/journal/check
```

reviews 文件为 UTF-8 JSON 对象，例如 `{"J0002":{"status":"需补证","note":"核对首表第 2 行与银行回单"}}`。键为当前结果返回的凭证索引，状态可选「已解释」「需补证」「确认差异」，依据 1 至 300 字。未复核的凭证不传。revision 用于发现误用旧结果，不是身份认证或签名。上传文件上限 20 MB，复核文件上限 8 MB。首表限制、分组口径与证据要求见[操作指南](usage.md)。
