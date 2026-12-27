# 原表公式核查的上游来源

[Spreadsheet Auditor](https://github.com/petehottelet/spreadsheet-auditor/tree/1db24bc0b3635f7728f72e76428b45fec346ca09) 固定提交 1db24bc0b3635f7728f72e76428b45fec346ca09，Copyright (c) 2026 Pete Hottelet。[MIT 许可原文](LICENSE.txt) 随模块分发。以下为审迹的改编，不代表原作者提供支持或确认核查结论。

| 上游代码 | 在审迹中的用途与改动 |
| --- | --- |
| [formula_parser.py](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/spreadsheet_auditor/formula_parser.py#L428) | formula.py 采用 openpyxl 分词、错误常量大写兼容及 split_sheet 引号与感叹号处理。限制引用、层级与令牌规模。取消跨文件公式缓存，无法解析的项交给人工。 |
| [range_checks.py](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/spreadsheet_auditor/range_checks.py#L271) | 移植 _is_expanding 和 _detect_exclusion 的四向相邻判断，限定间隔一格、同轴、非日期普通数字，增加中文小计排除。按 _SubtotalIndex 的稀疏索引方案重写同轴嵌套汇总检测，校验实际重合并区分 SUBTOTAL 嵌套语义。 |
| [finding.py](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/spreadsheet_auditor/finding.py#L50) | analysis.py 根据规则与位置、内容和证据生成 16 位十六进制指纹。与上游可跨行跟踪的身份算法不同，审迹将原件全摘要和程序版本单独绑定。 |
| [test_precision.py](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/tests/test_precision.py#L196) 和 [test_finding_identity.py](https://github.com/petehottelet/spreadsheet-auditor/blob/1db24bc0b3635f7728f72e76428b45fec346ca09/tests/test_finding_identity.py) | tests/test_workbook.py 移植原列漏项与异列合计、直接加减和小计混合的判例，另测原件变动、同名替换、安全导出和指纹稳定性。 |

仓库已有 openpyxl、defusedxml 和 XlsxWriter。按上游最低兼容版本将 openpyxl 下限调整到 3.1.5。未引入命令行、重算器、办公软件自动化或模型。XML 只按包内关系读取普通工作表，不打开外部目标。无上游工作簿或实际业务文件随代码发布。
