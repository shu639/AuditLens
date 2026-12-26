# 参与 AuditLens 开发

请遵循 [团队工作约定](AGENTS.md)。在 [Issues](https://github.com/shu639/AuditLens/issues) 选择或登记任务，确认没有重复开发。

## 开放式优化

“继续优化项目”这类任务先从入口、测试、反馈和文档排查问题，核对已有 Issue、PR 和分支。按独立验收点整理一批有依据的任务，复用已有 Issue，缺项分别使用[问题模板](.github/ISSUE_TEMPLATE/bug.md)或[设计模板](.github/ISSUE_TEMPLATE/design.md)登记。记录每项的复现步骤或使用场景、预期结果和验收条件。按用户要求、影响和依赖列出编号、优先顺序及理由。

一次只做队首一项。待该项合并、确认 Issue 关闭并同步本地 main 后，再核对下一项是否仍需开发。遇到阻碍，在该 Issue 说明已验证内容、阻碍和待办，未完成的 PR 保持草稿。已明确指定的单项任务直接按对应 Issue 推进。

## 每项的分支与合并

假设 Issue 编号是 42，工作区干净且本地 main 没有额外提交，可以运行以下命令。

```sh
git fetch origin main
git switch --no-track -c codex/42-evidence-filter origin/main
```

接续已有分支时先核对该分支和未合并的 PR，避免重复建分支。按[开发与验收指南](docs/contributing.md)实现和测试，检查差异与暂存区，运行 `git diff --cached --check`。提交后核对 origin 和待推送历史，用 `git push -u origin HEAD` 推送自己的分支。向 main 提交 PR，正文单独写一行 `Closes #42`。验收完成且要求的检查与评审通过后，通过 GitHub 合并。

确认 Issue 已关闭，核实远端 main 包含合并提交。工作区仍干净且 main 可快进时，按以下命令同步。若遇到分叉或其他协作者的未提交改动，保留现场，先核对原因。

```sh
git ls-remote origin refs/heads/main
git fetch origin main
git switch main
git merge --ff-only origin/main
git status -sb
```

下一项新分支从更新后的 `origin/main` 创建，替换示例中的编号和短名。逐项汇报 Issue、PR、验证结果、合并短哈希和剩余工作。
