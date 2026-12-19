---
kind: upgrade-guide
description: Search 与 Fetch HTTP 失败改为暴露提供方错误身份，不再始终使用 WEB_PROVIDER_ERROR。
---

# Search 与 Fetch 错误身份

[English](guide.md) | 中文

## 变更

公开的 `DeepSeekSearchApiProvider` 和 `DeepSeekFetchApiProvider` 保留 HTTP 响应中非空的错误 `code` 与 `name`，没有 name 时使用 `type`。此前全部 HTTP 失败都使用 `WebError` 和 `WEB_PROVIDER_ERROR`；只比较这两个值的消费者可能遗漏提供方错误。传输及响应格式错误仍使用 `WEB_PROVIDER_ERROR`，取消仍使用 `WEB_ABORTED`。

## 迁移

1. 继续按 `WebError` 处理失败，并遵守 Web 服务要求，容忍未知的 `error.code`；不要解析文案决定是否重试。
2. 账号接入方可配置公开 provider 选项 `formatError(DeepSeekWebFailure)`，通过已验证的失败事实生成自己的指引。格式化不改变凭据、派发、取消或机器身份；省略时保留官方恢复指引。
3. 通过实际工具验证一项结构化 HTTP 拒绝和一项网络失败，确认提供方身份进入 tool-result 元数据、请求只派发一次。无需迁移已存配置或 Session 数据。
