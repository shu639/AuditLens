# 总账凭证补证记录的归属与修改

IBM AgenticHarvest 0.1.0，Copyright IBM Corp. 2026，Apache License 2.0。随本模块保留[完整许可证](licenses/agenticharvest.txt)及[原 NOTICE](licenses/agenticharvest-notice.txt)。

- 源码固定在 [8313bf7f55b9180851545f0bda2059c077c4e214](https://github.com/IBM/agenticharvest/tree/8313bf7f55b9180851545f0bda2059c077c4e214)。[ExcelOCEL.map 和 _enrich](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/src/agenticharvest/domains/excel/ocel.py#L75-L176)与[对象标识](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/src/agenticharvest/domains/excel/ocel.py#L216-L229)的事件关联逻辑已改编至 trace.py。参考[模型](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/src/agenticharvest/core/events/model.py)改为内存中的小型对象表，按原件摘要、核查参数、凭证和物理行标识，不记录电脑路径。
- test_journal_review.py 改编[原测试](https://github.com/IBM/agenticharvest/blob/8313bf7f55b9180851545f0bda2059c077c4e214/tests/domains/excel/test_ocel.py)对角色、对象复用和上下级关系的断言。改用合成序时账和本机操作，另检验越界、跨凭证引用、旧记录、撤销与 Excel 文本安全。
- 只把确认和撤销的操作映射为指向工作簿、当前凭证、窗口原行与独立补证清单的关系，输出为审迹 Excel 工作底稿。未引入工具网关、宏、真实过账、脚本、第三方流程挖掘器或额外运行时依赖。审迹的判断逻辑由项目维护。
- 界面复用受限的 [LibreChat 引用筛选与 MIT 声明](../../frontend/shared/assistant/license.ts)。控制流见[协作说明](../../docs/research/review-assistant.md)。
