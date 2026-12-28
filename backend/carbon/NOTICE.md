# 碳审计模块的开源归属与修改

- OfinTech Desk v1.6.0，Copyright 2026 OFIN INC，Apache-2.0。[原许可](licenses/ofintech-desk.txt)与[原 NOTICE](licenses/ofintech-desk-notice.txt)。依据 [SourceBook](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/files/evidence.py#L47-L63)、[来源批注和底稿](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/files/xlsx.py)及[测试](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/tests/test_files.py#L125-L183)改编。monthly.py 改用因子名称、适用年度和填报位置分配版本内来源编号。output.py 改为 XlsxWriter 批注、固定目标的内部链接与缺口说明。测试采用合成台账。未引入上游桌面端、商标、链接服务和第三方组件。
- Green Software Foundation Impact Framework 1.2.0，Copyright (c) 2023 Green Software Foundation，MIT。[原许可](licenses/impact-framework.txt)。依据 [Multiply](https://github.com/Green-Software-Foundation/if/blob/cf6f3c0cb000b11b0cbdf5f9c262b0cffa639a71/src/if-run/builtins/multiply/index.ts)及[测试](https://github.com/Green-Software-Foundation/if/blob/cf6f3c0cb000b11b0cbdf5f9c262b0cffa639a71/src/__tests__/if-run/builtins/multiply.test.ts)在 monthly.py 和测试中移植逐行验证、保留原字段并追加乘积的过程。改用 Python Decimal、固定输入和单位换算，在此之前检查月度依据。未引入表达式执行、插件机制或 Node 运行时依赖。

审迹的证据判断、补证建议与复算规则由本项目维护。上述项目未对本模块及其结果作出认可。

## 范围编号与提取评测

- quantulum3 0.12.0，Copyright (c) 2016 Marco Lagi, nielstron, sohrabtowfighi, grhawk, Rodrigo Castro，[MIT](licenses/quantulum3.txt)。scopes.py 改编 [clean_text](https://github.com/nielstron/quantulum3/blob/b4737b5ffb69628f1d0024a99fdd82a330ec1b32/quantulum3/parser.py#L586-L601) 对 Unicode 符号和间隔的处理。仅对阅读副本执行，按中文与 Scope 标签、年份和计量单位判断数字角色，保留原始 PDF 片段和坐标。未引入英文数词、分类模型或调试日志。
- ClimateXtract 0.3.5，Copyright (c) 2026 ClimateXtract Team，[MIT](licenses/climatextract.txt)。[数值、单位和页码匹配](https://github.com/gist-sustainability/climatextract/blob/6aa1690d73701a52ffdfad2304c24cc42c8ab94e/climatextract/evaluate_helpers.py#L7-L92)移植至离线脚本 backend/benchmarks/scope_eval.py。按合成资料每一项比较 Decimal 数字、单位、年份、证据页及范围标签。未引入第三方样本、网络请求或模型运行环境。

## 碳审计意见协作

- Hermetic，Copyright (c) 2025 Hermetic Contributors，[MIT](licenses/hermetic.txt)。将 [grounding.ts 数字提取与证据比对](https://github.com/achalp/hermetic/blob/c3e03910096cdda32e52f103aa1bc06bc91db0bc/src/lib/pipeline/grounding.ts#L152-L277)和[测试](https://github.com/achalp/hermetic/blob/c3e03910096cdda32e52f103aa1bc06bc91db0bc/src/lib/pipeline/__tests__/grounding.test.ts)中的科学计数、千分位、百分比等处理改编至 grounding.py 和 test_carbon_review.py。改用 Unicode 规范化和 Decimal，保留单位、年度和小整数，按当前事项的整句和数值顺序严格比对。未引入上游货币量级、相对误差容忍、执行管道及第三方依赖。
- DeepAnalyze，Copyright (c) 2025 RUC-DataLab，[MIT](licenses/deepanalyze.txt)。参考 [extract_sections_from_history](https://github.com/ruc-datalab/DeepAnalyze/blob/afc697a11675c59683b9f6596c3ab3b3d661182a/API/utils.py#L254-L338) 改写 collaboration.py 的 review_sections。输入改为已确认或撤销的结构化记录，按记录号生成 Excel 追溯表和依据附表。不收集对话、模型生成的代码或执行结果，不引入模型权重、推理框架和脚本执行器。
- 浏览器沿用 [LibreChat 引用筛选移植与 MIT 声明](../../frontend/shared/assistant/license.ts)，仅展示当前发现或月份的本机证据，原始出处见[协作设计](../../docs/research/review-assistant.md)。

## 外购电力的气体与质量单位

- OpenSCM Units 0.6.4a1，Copyright (c) 2020-2024, Zebedee Nicholls, Sven Willner, Jared Lewis, Robert Gieseke。[BSD-3-Clause 全文](licenses/openscm-units.txt)。electricity.py 和 test_factor_boundaries.py 改编[质量和气体联合注册与别名](https://github.com/openscm/openscm-units/blob/c183647b146b06d99fb851a6f8a621dfaa27231f/src/openscm_units/_unit_registry.py#L302-L336)及[复合单位与量纲错误用例](https://github.com/openscm/openscm-units/blob/c183647b146b06d99fb851a6f8a621dfaa27231f/tests/unit/test_units.py#L185-L197)。改用封闭单位表、中文计量名称和 Decimal，限定外购电力，不加载换算上下文，不引入 GWP、上游依赖或数据。
- 江苏地点法与全国产品碳足迹例值分别来自[两份公开附件](../../docs/research/electricity-factors.md)。合成报告中的企业、用电量、适用年度假设与披露值均为测试设定。
