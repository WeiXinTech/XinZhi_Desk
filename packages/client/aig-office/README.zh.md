---
description: "为组合心织桌面端配置的用户提供心织品牌、面向办公的辅助能力与简洁账号身份展示。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-client-aig-office

[English](README.md) | 中文

## 概述

使用心织 智能空间，在同一工作区内完成调研、写作、分析、文档与编程任务。本层提供心织名称与图标、默认办公定位，以及显示用户与企业身份的简洁账号菜单。心织发行版将其与平台、模型两层一起组合。心织界面也承载会话健康投影、可配置的会话状态颜色，以及插件自有的“标为待办”右键菜单项。既有模型配置与 API Key 继续由原生模块保存，实际路由遵守模型集合的平台限定策略；权限和安全设置保留原生归属。


## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

心织私有发行版在基础、Web、平台、模型各层之后包含此组合包。配置文件与用户补丁位于内置默认值之后。[应用配置管理模块](../../boot/app-boot/README.zh.md)定义层的加载顺序与用户配置；心织桌面打包入口负责发行版入口。

### 账号与设置

桌面账号操作优先使用可选原生应用载体中的已安装版本，旧载体与 Web 回退到编译的 `DSH_CLIENT_VERSION`。内置 dsh/插件版本继续作为独立技术元数据保留。[Desktop owner](../../../apps/desktop/README.zh.md)维护该只读载体。

心织发行组合的模型限定、账号菜单邮件动作和个人额度入口由心织桌面配置定义；下文包行为说明现有接口。

桌面端账号菜单可打开原生设置、发起浏览器登录，并通过原生账号控制器退出登录。登录后的账号页显示当前用户与企业。身份查询失败时，已存储凭证的状态保持不变，并提供显式重试；每次进入设置也会刷新一次身份资料。

退出登录先查询原生运行中任务，再显示一次确认。查询失败时保留原生提示，说明退出登录可能中断账号任务。取消只关闭确认框，不会退出登录。退出失败时保留同一个确认框供重试。关闭活动登录会取消其当前尝试；已进入凭证提交阶段时不能中途关闭。

组合包关闭模型配置和 API Key 编辑，并用空组件占据公开 `settings.action/open-document` cell。原生预设选择、只读组合查看器、Cordis 卡片与运行控制保留可用。权限控制、会话展示和主题保留原生设置；不新增自动模型引导阻断欢迎页的本地查看选择。账号登录成功不会初始化或重写已选的默认模型。账号额度错误保留原生分类。办公界面不查询余额、赠金或赠金确认，也不显示钱包控件。

“意见反馈”调用办公集合固定的 `aigOffice/composeFeedback` Remote 动作。Host 请求系统邮件程序向 `feedbackEmail`（默认 `operation@weixintech.com`）撰写草稿，公开主题为“心织意见反馈”，用户自行填写和发送。不预填身份、设备资料、凭据、对话、日志、正文或附件，不宣称已发送。打开失败或邮箱尚未配置时，也可在对话框复制收件邮箱。旧 `contactFormUrl` 继续接受以兼容配置，但不再打开。“个人额度”打开平台提供器校验后的我方 Web 费用地址，不附加凭据或身份。Web 登录与企业选择仍由既有 Web 应用处理，桌面登录不等于 Web 自动登录。

终态失败和模型重试详情通过本集合的公开 `conversation.chat.node` 插槽展示。`ACCOUNT_SIGN_IN_REQUIRED` 在中英文下均引导登录心织，错误码和已持久化消息保持不变。AUTH 诊断以账号指引替代，额度与中断提示保留原义，未知的安全服务端消息继续展示。倒计时只显示已记录的重试安排；展示层不发请求、不清除 grant，卸载后恢复原生占位。

### 品牌与定位

侧边栏与会话欢迎区使用 AIGWeb 的同一心织图标。可见名称为心织，完整无障碍产品名称为心织 智能空间。品牌通过公开 slot 提供，不依赖账号服务。英文和中文文案由办公语言字典管理。登录对话框将“心织”单独居中成行，并在所有授权状态的说明下方展示“重庆未心科技有限公司”。

标准模式的默认定位强调办公任务，同时保留工具使用与编程能力。其他原生模式及其选择界面保留原有行为。后续配置文件和用户覆盖具有更高优先级。组合包不迁移偏好，不独立保存账号，也不替换工具或权限机制。

bundle 保留原生 `FEEDBACK_ONLY` Session 导出：用户明确反馈后，截至该反馈的对话日志默认发往 DeepSeek Harness 官方收集器。普通操作不触发 Session 上传。桌面产品遥测和产品埋点仍默认关闭。Session 持久化及 profile/用户明确上传设置保持原生；替代收集器就绪后可通过 `DSH_TELEMETRY_OTLP_URL` 切换。

-----

<a id="understand-the-implementation"></a>

## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

补丁停用官方品牌与账号界面行，插入本包的浏览器入口，并替换 Web 默认定位前缀。Host 仅发布校验后的公开反馈邮箱，生成的 Remote 不接受目标地址、正文或命令。已锁定的跨平台 `open` 依赖只接收安全构造的 mailto URI，不拼接 shell；原生窗口协议处理保持不变。原生账号控制器继续负责登录、取消、任务影响查询和凭证移除。平台集合提供不含 token 的用户与企业投影。Desktop 客户端先通过公开 `remote.$mount` API 挂载平台和办公集合生成的 Remote 贡献，再注册账号表面；账号作用域负责卸载该贡献，与品牌插槽的生命周期分开。

账号视图订阅原生状态帧，并将每次身份查询限定在对应的账号代次内。并发刷新共用一个请求。退出登录、较新的状态帧或插件 dispose（资源释放）会阻止旧响应发布。渲染器将稳定可观察对象转换为组件选择器钩子；组件只接收有类型的属性和原生基础组件。slot 注册、订阅与账号流跟随声明或注入作用域的生命周期。

include 插件会替换命中行的整个配置对象。办公组合包同时设置全局 `personaPrefix` 和标准模式的作用域定位开头，后者原本会遮蔽全局默认值。标准模式覆盖从已采用的公开 `@deepseek-ai/dsh-web-app/presets/standard.patch.yml` 导出生成，只改变定位开头。原生工具、表达式、后缀和安全配置保留，其他模式不变。用户补丁在其后应用。[系统提示词模块](../../core/system-prompt/README.zh.md)定义提示词组合。

采用上游变化或调整办公前缀后，执行 `pnpm --filter @deepseek-ai/dsh-client-aig-office run generate:preset-defaults` 并审阅生成的覆盖配置。打包会核对生成内容与来源；遇到改变的原生定位开头时明确拒绝，不猜测替换方式。

| 源文件 | 职责 |
|---|---|
| [cordis.patch.yml](cordis.patch.yml) | 办公默认值与浏览器行组合 |
| [preset-defaults.patch.yml](preset-defaults.patch.yml) | 保留已采用原生能力的标准定位生成配置 |
| [scripts/generate-preset-defaults.ts](scripts/generate-preset-defaults.ts) | 从来源生成模式配置并执行打包核对 |
| [src/client/index.ts](src/client/index.ts) | 跟随声明生命周期的品牌注册与原生账号操作 |
| [src/client/account-state.ts](src/client/account-state.ts) | 安全身份发布与请求生命周期 |
| [src/client/locales.ts](src/client/locales.ts) | 英文和中文产品文案 |
| [icon.svg](icon.svg) | 既有心织矢量图标 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [客户端包地图](../README.zh.md) — 浏览器功能归属与扩展规则。
- [UI slots](../ui-slots/README.zh.md) — 声明与占用者的生命周期。
- [原生账号插件](../../account/deepseek-account/README.zh.md) — 登录、取消与退出操作。
- [系统提示词](../../core/system-prompt/README.zh.md) — 定位与运行时上下文组合。

-----

<a id="model-experience"></a>
## 模型体验

### 办公系统提示词

#### 模型看到的内容

组合包向原生系统提示词模块提供下方的前缀模板。账号组件与品牌资源不添加模型输入。原生运行时上下文、工具描述及后续用户配置仍由既有模块管理。

##### 定位前缀模板

```markdown
You are 心织, an intelligent workspace powered by the {{model}} model. Help users complete office work such as research, writing, analysis, and creating useful documents. Use the available tools when useful, including writing, running, and debugging code when the task requires it.
```

#### Token 影响

办公前缀替换 Web 默认前缀。除模型名称外，其长度固定；它不会向提示词加入账号、企业或凭证数据。

#### KV Cache 影响

选择此定位会改变提示词开头的文本。相同有效提示词的重复请求仍遵循提供方的常规缓存行为；本包不保证缓存复用。

## 已知限制与延后工作

<a id="known-limitations-and-deferred-work"></a>

- 账号界面仅在桌面端渲染器中启用，并需要原生账号 RPC 与平台集合的安全资料 RPC。缺少这些服务时品牌仍可用。
- 本包是心织私有发行版的一层，不提供独立的平台部署或模型配置。
- 原生插件管理页仍不可用，其中的非模型设置也暂未恢复。
- 个人额度需要已收到原生账号视图，并正确配置可达的 Web 费用地址；浏览器可能需要单独登录。
- slot 占用者必须保持唯一。将官方品牌或账号界面与本组合包同时启用，会产生占用冲突。
- 图标保留既有固定品牌色；其余组件使用当前原生主题 token。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
