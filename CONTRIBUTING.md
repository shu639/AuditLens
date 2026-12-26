# 参与 AuditLens 开发

请遵循 [团队工作约定](AGENTS.md)。在 [Issues](https://github.com/shu639/AuditLens/issues) 选择或登记任务，确认没有重复开发。

假设 Issue 编号是 42，工作区干净且本地 main 没有额外提交，可以运行以下命令。

```sh
git fetch origin main
git switch --no-track -c codex/42-evidence-filter origin/main
```

按验收条件实现和测试后，检查差异、提交并用 `git push -u origin HEAD` 推送自己的分支。向 main 提交 PR，正文单独写一行 `Closes #42`。检查通过后合并，确认 Issue 自动关闭。
