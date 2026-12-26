# AuditLens 团队工作约定

所有协作者和 Codex 对话均遵守本文件。仓库为 [shu639/AuditLens](https://github.com/shu639/AuditLens)，默认集成分支为 main。

1. 开始前检查 `git status -sb`、分支、差异、暂存区和 origin 地址。先在 [GitHub Issues](https://github.com/shu639/AuditLens/issues) 搜索相关问题或设计需求。没有对应 Issue 就先创建，写明背景、期望结果、设计要求和验收条件。更新已有需求时补充原 Issue。不得写入真实客户资料、个人文件或密钥。
2. 每个新模块、修复或独立优化都从最新 origin/main 创建专属分支，格式为 `codex/<Issue编号>-<英文短名>`。同一模块接续工作时复用对应分支。不得在 main 开发或直接推送 main。多人或多对话同时工作时使用独立工作目录，保留他人改动和暂存内容。不要强推或重写共享历史。
3. 按可独立验证的阶段检查、提交并推送模块分支。只暂存相关文件或代码块，执行 `git diff --cached --check` 并检查全部待推送提交。排除凭据、真实审计资料、个人文件、压缩包和构建产物。无变化时跳过。
4. 运行相关测试。后端在根目录运行 `.venv\Scripts\python.exe -m pytest -q`，前端运行 `npm.cmd --prefix frontend run build`，关键流程在配套后端运行时执行 `npm.cmd --prefix frontend run test:e2e`。仅设计电脑端，检查 1280×720 与 1920×1080，沿用简洁黑白灰样式。验证失败先修复复测。
5. 推送前确认 origin 指向本仓库，当前分支与 Issue 一致且历史可快进。创建目标为 main 的 PR，在正文单独一行写 `Closes #编号`，说明变更和验证。可以先开草稿。完成验收、检查所有改动并通过要求的检查与评审后，转为就绪并通过 GitHub 合并到 main。未完成时保持草稿并在 Issue 记录阻碍。
6. 合并后核实 `git ls-remote origin refs/heads/main`、Issue 关闭状态，安全快进本地 main。汇报 Issue、PR、验证结果、合并短哈希和未推送部分。冲突、权限受限或来源不明的提交须保留现场并说明，禁止绕过检查。

用户已授权本仓库按以上流程登记任务、创建分支、提交推送、发起并合并已验收的 PR。其他协作者仍需遵守各自的权限和审批要求。
