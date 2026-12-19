---
description: "心织账号策略层：受限推理目的地、配置的个人额度页，以及用户与企业信息的安全展示；登录与凭据仍由原生账号插件负责。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-aig-platform

[English](README.md) | 中文

## 概述

此私有策略层运行在原生账号插件之上，而不是替换它。它把账号凭据限制在部署配置的推理目的地，发布配置的个人额度页，并读取可安全展示的用户与企业信息。PKCE、凭据、取消、退出以及全部 `account/*` Remote 仍由原生插件负责。

## 目录

- [使用本包](#use-this-package)
- [实现说明](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 启用方式

心织启动器先用部署的平台 origin、推理 origin 与桌面标识启用原生 `deepseek-account` 行，再用相同 origin 加推理路径与个人额度页插入本层。配置按此顺序加载两行。

### 部署字段

`platformOrigin` 与 `inferenceOrigin` 是唯一的账号与推理 origin。`inferencePaths` 列出账号凭据可到达的准确路径与以 `/*` 结尾的子树。`usageUrl` 是同源个人额度页，默认 `/credits`。`desktopPlatform` 标识桌面外壳；`allowLoopbackHttp` 仅用于开发夹具。

<a id="understand-the-implementation"></a>
## 实现说明

### 推理目的地

`resolveInferenceToken` 接收一次操作的完整资源集合，任一资源不在允许路径内即拒绝，然后只解析一次原生 token。`rejectToken` 把本次被拒的凭据交回原生插件，由它负责凭据移除。

### 身份与额度

`getAigProfile` 用捕获的平台会话读取 `/auth/desktop/profile`，只返回可展示的用户与企业字段。`aigAccount/getUsageUrl` Remote 发布配置的个人额度页，客户端不猜测路径。

### 钱包与通知

本层不使用钱包余额、赠金、充值与账号通知。原生入口仍然存在，但心织客户端不渲染也不调用它们。

<a id="further-exploration"></a>
## 延伸阅读

- [原生账号插件](../../account/deepseek-account/README.zh.md)负责登录、凭据与 Remote。
- 心织桌面部署 schema 定义部署输入与配置顺序。

<a id="model-experience"></a>
## 模型体验

None, as 本层只解析凭据与目的地，不增加模型可见输入。

#### KV Cache effect

不改变任何模型请求前缀。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 暂不支持组织切换：账号展示当前凭据的企业；多企业支持需要平台合同与客户端交互。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
