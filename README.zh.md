# 心织桌面

[English](README.md) | 中文

心织桌面是一款基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的日常办公桌面客户端。它保留 DSH 的插件式智能体运行时，并加入心织账号、模型路由、办公预设、桌面集成以及内置的**心织界面**插件（品牌、账号界面、会话状态颜色、右键选项和待办状态）。

本仓库是心织桌面客户端的公开源码入口。开发在分支上进行；心织主仓库仍是主要维护窗口，正式版本会同步到这里。

## 上游

当前采用的官方标签是 `dsh-v0.3.0-rc.4`，见 `aig/upstream.json`。上游文档保留在 `docs/`。

## 开发

使用 `pnpm install` 安装依赖，使用 `pnpm run build` 构建，并对改动过的包运行相关类型检查和目标测试。仓库内原有的工程规范仍是开发时的正式参考。

## 发布

当前公开 Beta 为 `0.3.0-beta`，提供 macOS（Apple 芯片）和 Windows 64 位版本。可从[心织下载页](https://beta-app.weixintech.com/aigongzuotai/desktop)下载。此版本使用固定自签名身份，macOS 未经 Apple 公证。它基于 DSH `dsh-v0.3.0-rc.4`，内置 xinzhi-cli 与 xinzhi Skill `0.1.2`。

## 社区与支持

欢迎提交 Issue 和 PR。PR 在本仓库受理；接受后的改动先由维护者在心织主仓库完成合并，再随下一次正式版本同步回来。贡献与正式版同步规则见 [CONTRIBUTING.zh.md](CONTRIBUTING.zh.md)。

## 许可

- 心织自有代码与插件：Apache License 2.0（`LICENSE`）。
- 心织文档与 Skill 文本：CC-BY-4.0（`LICENSE-CC-BY-4.0`）。
- 上游 DSH 与第三方组件保留各自的许可；见 `LICENSE-UPSTREAM-MIT`、`THIRD_PARTY_NOTICES.md` 及各包的许可文件。
