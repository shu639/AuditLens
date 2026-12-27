# 碳审计模块的开源归属与修改

- OfinTech Desk v1.6.0，Copyright 2026 OFIN INC，Apache-2.0。[原许可](licenses/ofintech-desk.txt)与[原 NOTICE](licenses/ofintech-desk-notice.txt)。依据 [SourceBook](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/files/evidence.py#L47-L63)、[来源批注和底稿](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/desk_engine/files/xlsx.py)及[测试](https://github.com/OfinTech/ofinTech-Desk/blob/144effa9d1806675e52948d0bfce3847fa5c56da/engine/tests/test_files.py#L125-L183)改编。monthly.py 改用因子名称、适用年度和填报位置分配版本内来源编号。output.py 改为 XlsxWriter 批注、固定目标的内部链接与缺口说明。测试采用合成台账。未引入上游桌面端、商标、链接服务和第三方组件。
- Green Software Foundation Impact Framework 1.2.0，Copyright (c) 2023 Green Software Foundation，MIT。[原许可](licenses/impact-framework.txt)。依据 [Multiply](https://github.com/Green-Software-Foundation/if/blob/cf6f3c0cb000b11b0cbdf5f9c262b0cffa639a71/src/if-run/builtins/multiply/index.ts)及[测试](https://github.com/Green-Software-Foundation/if/blob/cf6f3c0cb000b11b0cbdf5f9c262b0cffa639a71/src/__tests__/if-run/builtins/multiply.test.ts)在 monthly.py 和测试中移植逐行验证、保留原字段并追加乘积的过程。改用 Python Decimal、固定输入和单位换算，在此之前检查月度依据。未引入表达式执行、插件机制或 Node 运行时依赖。

审迹的证据判断、补证建议与复算规则由本项目维护。上述项目未对本模块及其结果作出认可。

## 范围编号与提取评测

- quantulum3 0.12.0，Copyright (c) 2016 Marco Lagi, nielstron, sohrabtowfighi, grhawk, Rodrigo Castro，[MIT](licenses/quantulum3.txt)。scopes.py 改编 [clean_text](https://github.com/nielstron/quantulum3/blob/b4737b5ffb69628f1d0024a99fdd82a330ec1b32/quantulum3/parser.py#L586-L601) 对 Unicode 符号和间隔的处理。仅对阅读副本执行，按中文与 Scope 标签、年份和计量单位判断数字角色，保留原始 PDF 片段和坐标。未引入英文数词、分类模型或调试日志。
- ClimateXtract 0.3.5，Copyright (c) 2026 ClimateXtract Team，[MIT](licenses/climatextract.txt)。[数值、单位和页码匹配](https://github.com/gist-sustainability/climatextract/blob/6aa1690d73701a52ffdfad2304c24cc42c8ab94e/climatextract/evaluate_helpers.py#L7-L92)移植至离线脚本 backend/benchmarks/scope_eval.py。按合成资料每一项比较 Decimal 数字、单位、年份、证据页及范围标签。未引入第三方样本、网络请求或模型运行环境。
