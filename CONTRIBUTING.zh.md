# 为心织桌面贡献

[English](CONTRIBUTING.md) | 中文

感谢你帮助改进心织桌面。本仓库是公开源码镜像；心织主仓库仍是主要维护与合并窗口。

## Issue 与 Pull Request

- 使用 GitHub Issue 表单报告问题或提出功能建议。请先搜索已有 Issue，并尽量提供最小复现或你想支持的使用场景。
- 欢迎提交聚焦的 Pull Request。请从当前 `main` 新建分支，不混入无关改动，并关联相关 Issue。
- GitHub 是公开受理入口。维护者评审并接受改动后，会在心织主仓库完成真实合并，再随下一次正式版本同步到这里。GitHub Pull Request 不会在此直接合并。
- 切勿包含凭据、访问令牌、个人信息、内部链接或任务编号、内部验收或部署记录，或未脱敏的日志。
- 构建、测试、风格和文档要求见 [aig/development.md](aig/development.md) 与 [AGENTS.md](AGENTS.md)。请说明你测试了什么、没有测试什么。
- 使用 [Pull Request 模板](.github/pull_request_template.md) 描述改动。

## 正式版本同步

正式版本指版本号正式升级的版本。它的安装包完成构建、公开发布和独立核验后，按以下固定流程更新 `main`：

1. 从当前 `main` 开始准备发布。不要把清理前的分支、旧标签或旧对象历史带回公开仓库。
2. 在心织主仓库对准确源码完成发布核验和评审，并使发布提交是当前公开 `main` 的后代。
3. 将主仓库 `main` 快进到该提交：`git merge --ff-only <release-commit>`。后续发行不得 squash、rebase、force-push，或再次创建新的初始提交。
4. 把同一提交同时推到两个 `main` 分支，再比较提交 ID，并确认 GitHub 仓库只有 `main` 和这一条历史。
5. 不要推送开发分支、旧标签或内部材料。验收与部署证据保留在内部仓库。

`0.3.0-beta` 快照的一次性历史清理已经完成。后续版本沿用同一条干净 `main` 历史。
