# 同名资料换版时如何核对证据

[操作指南](../usage.md) · [项目索引 M 组](audit-projects.md#m-桌面文件交互) · [入口测试](../../frontend/tests/entry.mjs)

## 风险与实务依据

同一目录中常会反复收到同名的「付款明细.xlsx」。如果选中 A 后改选不支持的 B，应用仍沿用 A，就可能把旧版数字送进新底稿。以 `51d9cec` 为基线，用模拟文件在 Chromium 复现，碳与合同两页提示错误时仍保留旧文件。总账与对账会清空该栏。

[《中国注册会计师审计准则第 1301 号》](https://www.cicpa.org.cn/ztzl1/Professional_standards/Professional_guidelines/201211/W020210421541238292032.pdf#page=4)第十三条讨论使用被审计单位生成的信息时，对可靠性及准确性、完整性的考虑。审迹用原件的 SHA-256 核对两个环节收到的字节是否相同。这是版本核对的一步，无法证明提供人身份、业务发生、账套完整或数据正确。准则并未规定采用本产品或这种界面。

## 操作与证据

| 操作 | 文件状态 | 可复核结果 |
| --- | --- | --- |
| 在电脑选择 A 后取消再次选取 | 保留 A 和另一栏 | 浏览器的 [cancel 事件](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/cancel_event)和选错文件分开处理 |
| 换成错误扩展名、空件、超限件或一栏拖入多件 | 清空该栏并停用开始按钮，另一栏不动 | 错误指向对应输入，显示原因和恢复办法。碳台账可明确放弃 |
| 从暂存区选择同名 C | 取出时核验原字节和有效期，按 File 实例显示摘要前 16 位 | 同名、同大小、同修改时间均不作为身份。焦点和悬停可核对完整信息 |
| 点击核查 | 后端按收到的 PDF 和 XLSX 分别计算摘要 | 碳底稿表 01 对照表 05，合同底稿表 01 对照表 04。核对原行和实数，保持原件不变 |
| 已选本机文件时点击模拟案例 | 进入模拟数据流程 | 检查合同案例请求路径和类型，所选文件不随案例提交 |

后缀和尺寸只作初筛，不能认证文件类型。提示「已选」时尚未完成服务端解析。本站还会校验结构、表头、页数和业务内容。文件名、客户数据和摘要均不应随测试日志上传。浏览器内暂存期限、权限及共用终端风险见[资料暂存](../usage.md#资料暂存)。

## 固定版本、迁移与取舍

2026 年 12 月 28 日核查。下列固定版均可回看代码和测试，近期发布仅作维护迹象。没有安装其整套依赖或运行上游构建。两份 MIT 原文保留在[分发代码](../../frontend/shared/upload/license.ts)，入口页可展开查看。

- [react-dropzone 14.3.8](https://github.com/react-dropzone/react-dropzone/tree/d6911c991e077151e302b599b92269432ab0472b)。将 [fileMatchSize 与 isEvtWithFiles](https://github.com/react-dropzone/react-dropzone/blob/d6911c991e077151e302b599b92269432ab0472b/src/utils/index.js)、[文档误拖保护与子元素计数](https://github.com/react-dropzone/react-dropzone/blob/d6911c991e077151e302b599b92269432ab0472b/src/index.js#L634-L665) 移植到 [files.ts](../../frontend/shared/upload/files.ts)。按单栏单件限制收窄到 PDF 和 XLSX，处理最小值、上限相等、超一字节、子事件及重复进入。将[边界用例](https://github.com/react-dropzone/react-dropzone/blob/d6911c991e077151e302b599b92269432ab0472b/src/utils/index.spec.js)和[拖放用例](https://github.com/react-dropzone/react-dropzone/blob/d6911c991e077151e302b599b92269432ab0472b/src/index.spec.js)改写为浏览器实测。未使用文件系统访问、目录遍历、类型嗅探或整套 Hook。核查时 releases/latest 为 v20.2.3。
- [GOV.UK Frontend 5.13.0 文件控件](https://github.com/alphagov/govuk-frontend/blob/5d0d8c33f3e503723761e574ba3da2bb8f4767ba/packages/govuk-frontend/src/govuk/components/file-upload/file-upload.mjs#L106-L125)。把说明、错误关联和礼貌播报移至 [StartPage](../../frontend/shared/StartPage.tsx)，保留原生文件输入，移除时还原键盘焦点。对照[无障碍测试](https://github.com/alphagov/govuk-frontend/blob/5d0d8c33f3e503723761e574ba3da2bb8f4767ba/packages/govuk-frontend/src/govuk/components/file-upload/accessibility.puppeteer.test.mjs)及[设计说明](https://design-system.service.gov.uk/components/file-upload/)。未复制主题和标识。核查时 releases/latest 为 v6.6.0。
- [USWDS 3.13.0 单文件处理](https://github.com/uswds/uswds/blob/b2c51533969062a5f025a8e750ac867edbaa6389/packages/usa-file-input/src/index.js)与[测试](https://github.com/uswds/uswds/blob/b2c51533969062a5f025a8e750ac867edbaa6389/packages/usa-file-input/src/test/single-file-input.spec.js)。参考[限制说明](https://designsystem.digital.gov/components/file-input/)和键盘交互。上游包含多种单独授权资产，本次只比较行为。核查时 releases/latest 为 v3.14.0。

检查[错误识别](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html)和[状态通知](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)所需的文字、焦点及关联属性。无障碍属性测试不能代替读屏用户测试。没有验证 Windows 系统对话框、企业实账或实际工作时间节省。
