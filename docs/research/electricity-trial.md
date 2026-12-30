# 没有电费单时，怎样复算一笔用电排放

[#38](https://github.com/shu639/AuditLens/issues/38) · 北京时间 2026 年 12 月 30 日 · [正式核查的来源与单位边界](electricity-factors.md) · [源码索引 P 组](audit-projects.md#p-中文电量与情景试算)

## 从假设到复核

1. 输入“2023年江苏用电十万度，排放是多少”。核对电量、单位、用电年度和地域，另行确认地点法。假设项目允许用 2023 年省级电力平均因子回算同年用电。公告于 2025 年印发，不能据此推定 2023 年当时已可用。
2. 十万度等于 100000 kWh，也等于 100 MWh。按江苏行计算 `100000 kWh × 0.5827 kgCO2/kWh = 58270 kgCO2`，除以 1000 得 **58.27 tCO2**。检查预览后确认。若改为十二万度，预期为 69.924 tCO2。确认修改再撤销，应回到 58.27 tCO2。
3. 仅有“十万度或二十万度”、跨年度电量、未列地域或不明单位时，先核对原始记录。没有适用依据时留待人工复核，不猜选全国值、不把缺项记零。试算在浏览器内完成，不需要模型或密钥。确认只记录模拟假设，不写入正式项目。

收到凭证后，可按计量点和起止日配对电费结算单与抄表记录。在同一计量边界、期间内没有换表或回卷时，用读数差乘倍率核对结算电量。出现差异，先查账期错位、估抄补差和分表归属，保留两边原行及解释。电费金额不能替代用电量。

[生态环境部发电设施指南第 13.1 条 d 项](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk06/202211/W020221109360334017790.pdf#page=16)按取数方式分别列举月度原始记录和结算凭证。这里的双向核对是模拟复核方法。实际项目须另查适用行业、指南版本、组织边界、交易属性和因子选用依据。

## 核对 38 条地点法数据

[生态环境部、国家统计局 2025 年第 47 号公告](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk01/202512/t20251231_1139517.html)于 2025-12-31 印发。[官方解读](https://www.mee.gov.cn/ywdt/zbft/202601/t20260105_1139911.shtml)说明核算电力消费间接 CO₂ 时，按规则要求选取地理范围。全国、区域、省级三种平均值只选其一。若仅给出江苏却指定区域平均，需要明确应采用哪个区域，不能自动套用江苏省级值。试算限定 2023 年用电和 2023 年因子，原表单位均为 kgCO2/kWh。

| [公告附件原表](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk01/202512/W020251231726284332528.pdf) | PDF 页 / 印刷页 | 原表首末行 | 条数 | 校验和 |
| --- | --- | --- | ---: | ---: |
| 表 1 全国 | 1 / 3 | 全国 0.5306 | 1 | 5306 |
| 表 2 区域 | 1 / 3 | 华北 0.6361 至西南 0.2472 | 7 | 34311 |
| 表 3 省级 | 1 / 3 | 北京 0.5554 至江苏 0.5827 | 10 | 58321 |
| [表 3 续表](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk01/202512/W020251231726284332528.pdf#page=2) | 2 / 4 | 浙江 0.4974 至新疆 0.6021 | 20 | 94196 |

将每行四位小数乘 10000 后按表、页分别求和。表 3 共 152517，三表合计 192134。这些整数只用于检查转录。调换两行也可能同和，仍应逐行检查地域、数值、表号及页码。已逐行对照[试算表](../../frontend/shared/practice/trial.ts)与公告附件。[回归用例](../../frontend/tests/trial-unit.mjs)包括分表计数、校验和、跨页定位及地理层级冲突。另用独立的高位优先读法生成 5 万组中文整数电量，转回整数后逐项比对原值和定点乘积。它只衡量规定语法的换算一致性，不能推断真实语音识别率。

附件表 4 扣除市场化交易的非化石能源电量，表 5 仅涉及化石能源，两者均不用于本试算。[2025 年第 19 号公告](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk01/202510/t20251024_1130734.html)署名 2025-09-28，2025-10-23 印发。[附件表 1，PDF 第 1 页、印刷页 3](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk01/202510/W020251024569470952545.pdf)的全国值 **0.5777 kgCO2e/kWh** 属于 2024 年[产品碳足迹](https://www.mee.gov.cn/ywdt/zbft/202510/t20251024_1130763.shtml)。生命周期边界、气体口径和数据年度均不同，禁止替换地点法因子。

## 交给 Excel 复核

导出 CSV 保留确认和撤销、原电量表达及单位、折合电量、因子原值、公式文本、结果、出处和待补证项。按记录号核对撤销指向，不能把历史版本相加。自由提问不写入 CSV。文件含用户确认的数值，分享前仍须检查。

依照微软的 [UTF-8 CSV 说明](https://support.microsoft.com/zh-cn/excel/opening-csv-utf-8-files-correctly-in-excel)，导出加 BOM 帮助识别编码。复核时在 Excel 选择“数据 → 获取数据 → 从文本/CSV”，确认 UTF-8 和逗号分隔，按 [Power Query 连接器说明](https://learn.microsoft.com/zh-cn/power-query/connectors/text-csv)关闭自动类型检测。先保留文本，避免丢掉华东因子 0.5500 的末尾零。在副本中仅将折合 kWh 和因子原值转为数值，另列相乘再除以 1000，与结果列核对。这是人工复核步骤，未在 Windows Excel 中实测。

## 代码取舍

固定版本、提交日期和许可证见 [P01 至 P04](audit-projects.md#p-中文电量与情景试算)。逐份检查了实现、测试及依赖声明，未运行上游完整测试。仅改编 P01，未引入新运行时依赖。

- **cn2an 0.5.24**。依据 Ailln 的 [MIT 许可及改动说明](../../frontend/shared/practice/quantityLicense.ts)，将[严格语法](https://github.com/Ailln/cn2an/blob/7c9ba0770b129960d9b6e6c6b2b46c00ec580778/cn2an/cn2an.py#L91-L110)、逆序整数换算和[中文数词用例](https://github.com/Ailln/cn2an/blob/7c9ba0770b129960d9b6e6c6b2b46c00ec580778/cn2an/cn2an_test.py#L8-L75)改编到 [quantity.ts](../../frontend/shared/practice/quantity.ts) 和[单元测试](../../frontend/tests/quantity-unit.mjs)。不引入 Python 的 [proces 依赖](https://github.com/Ailln/cn2an/blob/7c9ba0770b129960d9b6e6c6b2b46c00ec580778/requirements.txt)，不推断“四万五”的省略位。先拆完整单位，再将电量按百万分之一 kWh 用 BigInt 存储。四位因子转为整数相乘，按 13 位小数还原吨数，避免浮点舍入。
- **nzh 1.0.14**。核对[插零和小数样本](https://github.com/cnwhy/nzh/blob/71f536cd4ef1cb37bc68cdc3a45b3ea61fcc7153/test/testData.js#L43-L75)。默认解码用浮点数，包声明 BSD-2-Clause，固定提交未见独立许可文件，不复制。
- **convert-units 3.0.0-beta.8**。包声明 MIT，许可正文首字有多余字符。对照[能量测试](https://github.com/convert-units/convert-units/blob/3de065f71126eb0c1d82f9f154d309012fcdf8ee/src/definitions/__tests__/energy.test.ts#L270-L288)，1 MWh 等于十亿 mWh。只接受明确支持的电量单位，拒绝将 mWh 自动改为 MWh。
- **big.js 7.0.1**。MIT。[乘法测试](https://github.com/MikeMcl/big.js/blob/cdbc06f1d5ae9be429b97f433ee884cf9ad28072/test/methods/times.js)覆盖零、符号和字符串操作数。此处只需整数乘法与固定小数点移位，未采用通用十进制库。后三项的包清单均未声明运行时依赖。
