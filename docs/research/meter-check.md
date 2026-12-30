# 电表和账单能否对上

[#43](https://github.com/shu639/AuditLens/issues/43) · [项目索引 Q 组](audit-projects.md#q-电表读数与结算电量) · [用电排放试算](electricity-trial.md)

## 先确认能否比较

用一块表的正向累计有功读数（kWh）核对同一期间、同一计量边界的结算电量。先查表号、抄表起止时刻、账单用电期间、计量点和倍率记录。开票日期不能代替用电期间。四个起止日期都未填时，须人工确认同期间、同表和同边界。填了部分日期则需补齐。

- **日期冲突就停止。** 抄表覆盖 5 月 1–31 日，账单覆盖 6 月 1–30 日。即使两边都为 100000 kWh，甚至两期应付金额相同，也不能确认或导出“一致”。应补取 5 月账单或 6 月抄表单。
- **不能重复乘倍率。** 查原表是否已折算为实际电量。倍率不明、期中更改倍率、换表、回卷、反向送电或期末小于期初时，先取得分段记录及说明。不要补零、取绝对值或沿用上一期倍率。

## 用同一组模拟读数复算

输入“上次抄表1000，本次抄表2250，倍率80，账单98 MWh”。假定上述条件均已核实，表底差 1250，复算电量为 `(2250 − 1000) × 80 = 100000 kWh`。差额始终按**复算减账单**计算。

| 账单原值 | 折合 kWh | 差额 kWh | 复核提示 |
| --- | ---: | ---: | --- |
| 98 MWh | 98000 | +2000 | 复算较多，查估抄和未结转电量 |
| 100 MWh | 100000 | 0 | 仅表示可比条件下两数相等 |
| 102 MWh | 102000 | −2000 | 复算较少，查损耗、退补和合并计费 |

确认第一版，修改账单为 100 MWh 再确认。撤销后应恢复 +2000 kWh。CSV 将方向和绝对值分列。按操作顺序回读，“多”记正、“少”记负、“相等”记零，勿把不同版本相加。差额仅供追查，模拟记录不代替凭证，也不自动写入排放试算或正式项目。

**用 Excel 复核。** 按[文本导入步骤](electricity-trial.md#交给-excel-复核)保留原字段。在副本空白表中将本例的期初、期末、倍率和账单 MWh 分别填入 A2 至 D2。用 `=(B2-A2)*C2` 求 E2，用 `=D2*1000` 求 F2，用 `=E2-F2` 核对差额。账单已是 kWh 时用 `=D2`。长数字或高精度小数须保留文本并用十进制工具另核，[Excel 浮点限制](https://learn.microsoft.com/zh-cn/troubleshoot/microsoft-365-apps/excel/floating-point-arithmetic-inaccurate-result)可能改变末位。本步骤未在 Windows Excel 实测。

也可取[校园交接练习](workbook-audit.md#可复做的校园练习)中 `campus-handoff.xlsx` 的「05 首批抄表单」D2、E2，分别为 25000、125000。该[模拟表](../../backend/benchmarks/campus.py#L264-L291)按读数直接作差，练习时明确填倍率 1。另设同月模拟账单 100 MWh，得到差额 0。F2 是同一行的计算结果，不能充作独立账单。

## 依据和适用范围

- [国家发展改革委令第 14 号《供电营业规则》](https://zfxxgk.ndrc.gov.cn/web/iteminfo.jsp?id=20347)自 2024 年 6 月 1 日施行。第 77 条涉及计量点与产权分界处不一致时的损耗，第 83 条涉及倍率不符和退补，第 84、85 条涉及据表计费、补抄与后续结清。实际项目应查所属期间的规则、合同和结算明细。
- [生态环境部 2026 版发电设施核查指南，PDF 第 23 页、印刷页 21，表 14](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk06/202606/W020260629673486224832.pdf#page=23)针对**发电量**，可用表底差乘倍率验算。此处只借用验算思路。
- [2022 版表 14，PDF 第 22–23 页](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk06/202212/W020221223393734038231.pdf#page=22)针对**购入使用电量**，列举原始记录、抄表单和下网结算凭证交叉核对。[更新通知](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk06/202606/t20260629_1160473.html)适用于自 2026 年度起的全国碳市场发电行业，[修改说明第二项](https://www.mee.gov.cn/xxgk2018/xxgk/xxgk06/202606/W020260629673484936970.pdf#page=2)已删除购入使用电力排放相关内容。旧表仅作历史方法参考。两版指南都不能推出所有用户的账单必须等于表底差乘倍率。

## 复用与限制

- **P04　big.js 7.0.1**。索引的 2025-04-22 快照用于初次比较。此次 [npm 版本](https://registry.npmjs.org/big.js/7.0.1)的 `gitHead` 对应 [2025-04-21 的 v7.0.1](https://github.com/MikeMcl/big.js/tree/e19cc83cb965bdef18cb31423d81f60140c9e7be)，已核对安装包的实现、[本地归属说明](../../frontend/shared/practice/meterLicense.ts)和 [MIT 许可](https://github.com/MikeMcl/big.js/blob/e19cc83cb965bdef18cb31423d81f60140c9e7be/LICENCE.md)。以校验后的十进制字符串做[减法](https://github.com/MikeMcl/big.js/blob/e19cc83cb965bdef18cb31423d81f60140c9e7be/big.mjs#L496-L605)、[乘法](https://github.com/MikeMcl/big.js/blob/e19cc83cb965bdef18cb31423d81f60140c9e7be/big.mjs#L838-L900)与[比较](https://github.com/MikeMcl/big.js/blob/e19cc83cb965bdef18cb31423d81f60140c9e7be/big.mjs#L306-L337)，改编[差值](https://github.com/MikeMcl/big.js/blob/e19cc83cb965bdef18cb31423d81f60140c9e7be/test/methods/minus.js#L26-L43)及[乘积](https://github.com/MikeMcl/big.js/blob/e19cc83cb965bdef18cb31423d81f60140c9e7be/test/methods/times.js#L23-L38)用例。库无运行时依赖。[锁文件](../../frontend/package-lock.json)另列开发类型包 `@types/big.js@7.0.0`（MIT）。
- **Q01　Home Assistant Core 2026.12.4**。[累计差值](https://github.com/home-assistant/core/blob/cd52891c1d391d0dcb625381e3a9462a06baab25/homeassistant/components/utility_meter/sensor.py#L412-L434)依赖重置模式，[负向调整](https://github.com/home-assistant/core/blob/cd52891c1d391d0dcb625381e3a9462a06baab25/homeassistant/components/utility_meter/sensor.py#L484-L497)受净消耗设置限制。对照[负差测试](https://github.com/home-assistant/core/blob/cd52891c1d391d0dcb625381e3a9462a06baab25/tests/components/utility_meter/test_sensor.py#L1377-L1431)和[中断恢复测试](https://github.com/home-assistant/core/blob/cd52891c1d391d0dcb625381e3a9462a06baab25/tests/components/utility_meter/test_sensor.py#L1575-L1665)。单次核查没有连续传感器历史，读数倒退或缺失须待查。仅研究 [Apache-2.0](https://github.com/home-assistant/core/blob/cd52891c1d391d0dcb625381e3a9462a06baab25/LICENSE.md) 源码，未移植组件或引入其调度依赖 cronsim。未运行两项目的完整上游测试。
