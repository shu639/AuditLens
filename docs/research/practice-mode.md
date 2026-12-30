# 从一句问题进入真实的模拟核查

[使用步骤](../usage.md#没有文件先做一次练习) · [上游项目清单](audit-projects.md#n-无文件体验与问题选择) · [来源与许可全文](../../frontend/shared/practice/license.ts)

带电量的试算请求可在同一入口进入[本机用电试算](electricity-trial.md)。用户确认的假设只用于本次预览和导出，不会填入下列固定练习，固定练习也不会覆盖试算输入。

## 为什么用模拟资料

审计助理第一次接触某类业务时，手边可能没有合规、完整的原件。拿到案例后，真正需要学习的是哪些数字能相减、如何回看原行、应该追问什么，以及怎么保留复核轨迹。

[Power BI 学习样本](https://learn.microsoft.com/en-us/power-bi/create-reports/sample-datasets)提供可实际操作的示例数据。[Metabase 提问教程](https://www.metabase.com/docs/latest/getting-started/ask-a-question)从 Sample Database 的 Invoices 进入查询。这两种方式都让用户直接使用产品的分析功能。审迹给现有的内置资料加上通俗问题和操作指引，不导入这些产品的样本。参考[证据可靠性要求与同名换件案例](desktop-entry.md)，将练习和实际项目分开。模拟运行不能支持对任何真实单位的审计判断。

| 入口问题 | 真实操作 | 可检查的证据和边界 |
| --- | --- | --- |
| 用多少电，算出多少排放 | 按原文的电量和因子重算，查看台账、声明与历史核查 | 模拟用电 10,000,000 kWh，因子 0.5366 kgCO₂e/kWh。复算 5,366 tCO₂e，披露 4,850 tCO₂e。差 516 吨仍需核实因子与核算边界 |
| 合同款有没有付多 | 查看合同条款、付款阶段、关联流水和意见 | 模拟付款 108 万元与合同额 100 万元相差 8 万元。还要检查是否有补充协议、退款或特殊支付条件 |
| 借贷合计一样，还有错吗 | 逐张点选凭证检查分录，起草补证清单 | 模拟 J0002 和 J0004 各差 200 元，方向相反，总计抵销不能消除单据层面的疑问 |
| 银行和账面差在哪里 | 按流水号回查两边收付，人工决定是否配对 | HK-002 的两笔运费为 3,160 元和 3,190 元，另有 25 元手续费。不能用手续费冲平差异 |

此外可练习核对减排声明、异常能耗、重复支付、分期付款、重复分录、跨月红字、同额多候选、跨月到账和拆合配对。案例清单见 [catalog.ts](../../frontend/shared/practice/catalog.ts)。

## 固定源码与实际改动

以下为 2026 年 12 月 28 日的源码核对。查看上游测试用来理解语义，未运行上游完整测试，也未安装这些组件或其传递依赖。

- [MiniSearch 7.3.0 评分函数](https://github.com/lucaong/minisearch/blob/a8bcf33828a1aa35de8f0334c7396a756f5737ce/src/MiniSearch.ts#L2211-L2224)和[参数测试](https://github.com/lucaong/minisearch/blob/a8bcf33828a1aa35de8f0334c7396a756f5737ce/src/MiniSearch.test.js#L1478-L1494)。MIT，Luca Ongaro。移植 BM25+ 评分与 k、b、d 参数比较。13 道题按独立词项计数，输入限 240 字符，先做 NFKC、大小写和空白标点规范化。去掉同词与嵌套短词，限制长词加权。无需加载外部索引。「重复付款」优先查重复记录，「合并付款」进入一对多。多领域保留选项，不用排名推断风险。
- [cmdk 1.1.1 键盘处理](https://github.com/pacocoursey/cmdk/blob/dd2250ed608443e8f32bafc5fa2d1d07a3746aa3/cmdk/src/index.tsx#L579-L625)和[方向键测试](https://github.com/pacocoursey/cmdk/blob/dd2250ed608443e8f32bafc5fa2d1d07a3746aa3/test/keybind.test.ts)。MIT，Paco Coursey。保留组合输入阶段的按键保护，适配原生对话框与按钮。方向键只移动焦点，回车选定。另核对 [MDN isComposing](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/isComposing) 和 [WAI 模态对话框模式](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)。
- [Driver.js 1.14.0 引导流程](https://github.com/kamranahmedse/driver.js/blob/7c442ae7e2722585de297ffe97b6e3e99e951b45/packages/driver/src/core/engine.ts)与[实际操作驱动的测试](https://github.com/kamranahmedse/driver.js/blob/7c442ae7e2722585de297ffe97b6e3e99e951b45/apps/playground/e2e/action-driven.spec.ts)，MIT。借鉴步骤与操作目标分离，在工作台保留导航条，避免遮住合同原文、表格和助手。未移植引导引擎。
- [Fuse 7.6.0-beta.7 的 Bitap](https://github.com/krisk/Fuse/blob/298c83769bca10b5785f7f0ac377b2ff2cf72a69/src/search/fuzzy/bitap.ts)与[模糊检索测试](https://github.com/krisk/Fuse/blob/298c83769bca10b5785f7f0ac377b2ff2cf72a69/test/fuzzy-search.test.js)，Apache-2.0。暂不以字符编辑距离近似业务词。[string-similarity 4.0.4 源码](https://github.com/aceakash/string-similarity/blob/41b2e0682f32cbd3c64eda62070fd2fdbddab381/src/index.js)与[样本](https://github.com/aceakash/string-similarity/blob/41b2e0682f32cbd3c64eda62070fd2fdbddab381/src/spec/index.spec.js)按字符对比较，项目已归档，LICENSE 为 MIT，[包声明](https://github.com/aceakash/string-similarity/blob/41b2e0682f32cbd3c64eda62070fd2fdbddab381/package.json)为 ISC。两者均未使用。

## 隔离与失败处理

问题只参与浏览器内的选择，不保存到 URL、浏览器数据库或后台，不请求麦克风。系统听写的处理方式取决于设备和输入法。词表有限，可能误匹配，随时可改选或回到全部场景。仅传内置编号，资料来自本站的模拟数据生成器。练习中的核查、保存和底稿导出走本站后端。请只填模拟意见。

原入口保留在不可交互的页面区域。练习使用另一份组件状态。碳与合同按会话标识、模式和分开的 Cookie 取件，拒绝在练习中上传原件或恢复项目。助手仅提供本机建议。退出练习只清理相应模拟会话。总账与银行使用内置编号重算，编辑保留在当前页面。练习底稿在首表标出模拟来源。

关闭浏览器或中途断线可能留下有期限的模拟会话。练习与正式项目共用服务器限额，同一浏览器的两个同类练习会争用练习会话，旧页不能写入或删除新会话。重新打开网页不能恢复未导出的练习意见。需要原件的工作应回到正式入口进行。
