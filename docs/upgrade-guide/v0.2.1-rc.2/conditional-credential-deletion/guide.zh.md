---
kind: upgrade-guide
description: "CredentialProvider 实现必须支持条件删除，并返回是否实际移除了记录。"
---

# 凭据删除在同一独占操作中检查当前记录

[English](guide.md) | 中文

## 变更

`@deepseek-ai/dsh-credentials` 的 `CredentialProvider.deleteRecord` 新增可选的同步判断函数，返回类型从 `Promise<void>` 改为 `Promise<boolean>`。只有提交了删除才返回 true；记录不存在或判断拒绝时返回 false。判断函数在存储取得写入独占并重新读取后检查当前记录，抛出异常则拒绝操作且不删除记录。

自定义凭据提供者和测试替身必须实现上述行为。现有调用方若只是等待无条件删除，移除语义保持不变。账号凭据拒绝使用条件删除，避免迟到响应移除另一进程刚提交的新登录。

## 迁移

1. 更新所有 `CredentialProvider` 子类和结构化测试替身，让 `deleteRecord` 接受 `predicate?: (current: CredentialRecord) => boolean` 并返回 `Promise<boolean>`。
2. 在与修改操作相同的独占保护内重新读取记录并执行判断。返回 false 或抛出异常时保留记录；记录不存在时不调用判断。只有实际完成删除才发布删除通知。分别调用 `readRecord` 和 `deleteRecord` 无法提供此保证。
3. 对明确要求 `Promise<void>` 的回调，等待删除完成，但不返回其布尔结果。
4. 对自定义消费方运行类型检查，并测试条件删除等待写锁期间提交新凭据的情况。确认新凭据仍在存储中，且没有发布删除通知；匹配、拒绝、不存在和抛出异常的判断也须符合各自约定。
