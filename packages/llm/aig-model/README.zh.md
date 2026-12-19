---
description: "心织账号模型路由与独立的原生 DeepSeek 搜索。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-aig-model

[English](README.md) | 中文

## 概述

提供限定平台的对话与网页搜索，保留原生流式处理、Files、工具和推理等级。心织启动器将本层与平台、办公集合一同组合，并要求明确的部署事实。已有 BYO 密钥、地址、配置和历史保留，但不能在此发行组合中提供实际模型路由。


## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [验证](#verification)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

### 安装到 profile

[心织 profile 启动器](../../../aig/scripts/run-profile.mjs)和 [Desktop 启动入口](../../../aig/desktop/runtime.mjs)将本机安装的 bundle 与平台、办公集合一同选择。它们先组合原生 base 和 web 层，再组合三个心织层。使用私有发行的启动器与明确的部署文档；本私有包不承诺可从公共 npm 安装。

### 可用能力

provider 显示为 **心织**，目录模型显示为 **自动路由模型**，内部 id 保持 `deepseek-account`。搜索入口 `@deepseek-ai/dsh-aig-model/search` 仅提供平台搜索。其原生 provider id `deepseek-official` 标识现有搜索路由，不负责选择官方账号端点。

`cordis.patch.yml` 是本集合的 bundle 补丁，须在原生产品 bundle 之后、profile 和用户覆盖层之前应用。它禁用原生账号、BYO 和搜索注册器，插入 `aig-model` 与 `aig-search`，为对话和摘要配置平台默认模型。随插件生命周期注册的 LLM 路由策略还会过滤目录，并在覆盖或重载后拒绝非平台调用。只读历史不追加选择；没有待选项或已用模型的空会话读取原生当前默认值，包括创建后的实时配置变化；普通 Session 在图片能力校验及提示词接收前使用原生选择命令，进程内子任务使用原生 `installModelSelection`。新子任务在自身首个请求头之前采用已验证的本次选项，续聊和恢复采用自身最新请求头，排除继承的父任务请求头。由适配器补全的推理等级仍是动态默认值，不会固化为显式选择。原生模型切换提示保留旧轮次归属。登录不改写模型选择或密钥。

心织启动器在启动前验证非秘密部署文档，并通过 `DSH_XINZHI_DESKTOP_CONFIG` 向这些补丁表达式提供文档。模型和搜索入口分别读取 `model` 和 `search`；bundle 的 `agent-default-model` 补丁读取 `defaultModel`。缺少部署事实时必须停止心织启动，不得为账号路由添加官方端点或模型目录回退。

部署文档提供以下模型与搜索部分。示例域名和别名只用于说明配置，必须替换为已验证的部署事实；完整文档还要求[部署校验器](../../../aig/desktop/deployment.mjs)定义的平台策略、schema 版本及选中默认模型。

```yaml
model:
  baseURL: https://gateway.example
  models:
    - id: deployment-chat-alias
      name: 心织对话
search:
  aig:
    baseURL: https://gateway.example/gateway/search/v1
    model: deployment-search-alias
```

对应的平台策略必须在明确的推理来源上授权实际的 `/v1/messages`、`/v1/files`、`/v1/files/*` 和 `/gateway/search/v1/messages` 路径。Files 资源本身和后代规则必须同时存在。部署采用其他前缀时，策略也必须相应调整。模型 `baseURL` 遵循原生约定：路径未以 `/v1` 结尾时追加 `/v1`，再使用 `/messages` 和 `/files`。搜索的 `aig.baseURL` 已包含 API 版本路径，原生 provider 只追加 `/messages`。

bundle 默认禁用原生 `session-log-deepseek`：模型请求发送本次必要 Messages 输入，不额外附加本地 Session 事件日志副本。共享扩展注册器和用户覆盖层继续保留；用户可以在更高配置层明确选择不同的会话日志策略。

### 模型配置

`baseURL` 和非空 `models` 目录是必填项。每个目录项只要求线上的 `id`；可选的 `name`、`description`、`contextWindow`、`maxTokens`、图片能力和历史更新能力采用原生 schema。只有网关支持时才声明相应能力。未登录时也以“自动路由模型”显示这些公开别名，发现过程不发送网络请求。`defaultModel` 指定迁移目标且必须属于目录，省略或留空时使用首项；服务器仍对每次实际调用授权。

其他请求选项使用原生 Messages 配置，包括思考模式、推理强度、图片限制、Files 过期与清理、空闲超时和重试策略。一次请求共同捕获端点与目录。volatile 重试策略变更会原子更新后续调用使用的注册信息，不修改已准备的调用。

### 搜索配置

`aig.baseURL` 和 `aig.model` 是必填项。`aig.apiVersion`、`aig.maxTokens` 和 `aig.maxUses` 采用原生协议默认值与校验。每次操作只捕获一次搜索选项。

原有顶层搜索字段继续接受，以兼容既有配置，但不参与派发或凭据解析。发起 Session 最新的 `request/context` 决定路由：

| 发起上下文 | 目标与鉴权 |
| --- | --- |
| `provider: deepseek-account` | 仅使用明确的 `aig` 端点和账号 grant |
| 其他 provider，或没有发起 Agent | 在解析密钥或派发 HTTP 前拒绝 |

账号搜索缺少 grant 或目标未获授权时，在 HTTP 派发前失败，不会回退到顶层用户密钥。其他已登录 Session 不会为无会话搜索授权。任何失败都不回退 ambient 密钥、地址或官方默认。

这些字段是由原生 volatile 引用支持的插件 Config 值，本集合不创建独立的 Settings 命名空间。后续 profile 版本须保留稳定的 `aig-search` Cordis entry id；bundle 层不会覆盖该 entry 在更高层级的值。

### 独立 Search 与 Fetch API

省略 `search.aig.api` 时，两条独立 API 均关闭，Messages 搜索配置保持原值。配置独立 API 时，必须明确提供与平台推理 origin 同源的 `search.aig.api.baseURL`，例如 `https://gateway.example/v1/tools`。实际追加的 `/search` 和 `/fetch` 路径必须同时获准；部署校验器要求每条路径都有精确策略项，即使只启用其中一项能力。Fetch body 内的网页 URL 是交给网关处理的内容，不能作为接收桌面 grant 的授权目的地。

`searchEnabled` 和 `fetchEnabled` 各自默认为 `false`。显式启用只使对应已注册 provider 可用，不改变 `web.searchProvider` 或 `web.fetchProvider`。隔离验证明确选择 `deepseek-search-api` 和 `deepseek-fetch-api`。关闭或移除已选 provider 时，返回原生不可用或缺失错误，不自动选择替代 provider。`count` 默认 10，接受 1 至 50 的整数，单次请求较小的结果上限优先。`sendOriginalQuestion` 默认 true：Search 将最近一条人工问题交给原生逻辑折叠空白，并按 Unicode 字符截取前 128 字；false 时省略该字段。原生 Search 固定发送 `need_content: false`，不推断 localization。Fetch 只发送 `{ "url": "..." }`。

两项操作都要求发起 Session 使用账号路由，且一个 AIG grant 获准用于完整 API 目的地对。缺少 grant 或目的地被拒绝时，在派发前抛错，不选择原生 API Key 鉴权。网关分别校验 `search:use` 与 `fetch:use`；桌面不解析不透明 token 猜测 scope。Fetch 权限拒绝保留 grant，并显示网关固定文案，让用户按原授权流程处理；不会清除其他权限、自动重试、切 provider 或发起登录。

官方 `web-deepseek-api` 注册器继续禁用。其设置控制器读取官方命名空间，并共同编辑两项选择，因此本集合不开放该共同开关。公开 provider 类提供带类型的 `formatError` 指引。本集合保留服务端错误名称/type 与 code，仅对 HTTP 401 提供心织登录指引；scope、额度、限流和服务错误保留服务端文案，网络失败保留结果未知且不自动重放。面向用户开放共同开关仍须完成两项网关能力、关闭与权限行为和计量，不能靠改写错误字符串推断这些结果。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

模型入口注入 `llm` 和 `aigPlatform`，搜索注入 `web` 和 `aigPlatform`。可选的原生附件、文件系统、请求扩展、Settings、Agent 和凭据服务保持现有合同。

| 源码 | 职责 |
| --- | --- |
| [Bundle 补丁](cordis.patch.yml) | 禁用被替换的注册器，插入两个 Host 入口，并提供低优先级默认模型 |
| [模型入口](src/index.ts)与 [Files 委托](src/files.ts) | 使用原生适配器与 store，增加账号鉴权及精确目标检查 |
| [搜索入口](src/search.ts) | 将 Messages 搜索及各自控制启用的 JSON Search/Fetch 限定于活动平台请求 |

`resolveAigAuth` 在策略层接受目标后，通过 `ctx.deepseekAuth` 授权精确的 Messages 与 Files 目标，只释放绑定该部署的账号凭据。不从设置对象、环境密钥或浏览器存储直接读取账号凭据。`registerRoutePolicy` 把整个运行时限制在编目内的平台模型，压缩目标由配置的平台摘要模型对决定。原生传输继续禁止 HTTP 重定向。

传播到 `auth.onRequestError` 的原生请求错误保留状态码及失败详情。携带 HTTP 401 的带类型 `LlmError` 映射为 `ACCOUNT_TOKEN_INVALID`，通过原生代际检查拒绝此次请求捕获的 token；旧请求失败不能清除替换后的登录。原生 Files 上传恢复可能在到达该钩子前包装上传错误并继续使用内联图片，因此单独的上传 401 不保证清除 grant。HTTP 403、限流和服务器错误保留 grant。只有携带 HTTP 402 的原生配额失败才映射为 `ACCOUNT_QUOTA`；缺少该状态码的流内配额分类保留原生 `QUOTA`。

公开的 `DeepSeekAdapter` 使用原生附件、扩展、归因和重试钩子装配。它使用的原生 `DeepSeekFileStore` 接收一个 fetch 包装函数，在每次派发时同时用此次操作捕获的 Files 根路径与平台策略检查 URL 归一化后的实际目标。每个明确的 connection 委托给绑定该根路径的原生 store，并发操作不会替换彼此的根路径。检查覆盖分页查询、上传和删除。服务器返回的 file id 若造成资源路径逃逸，会在派发前被拒绝；上传复用、过期、配额清理、取消和重定向处理保持原生实现，不另建 Files 协议实现。

搜索通过区分账号路由的选项解析器注册公开的 `DeepSeekSearchProvider`，保留原生非流式请求、网页搜索工具、引用解析、Session 请求事件、取消与错误行为。公开搜索 provider 没有在拒绝钩子中暴露带类型的 HTTP 状态码；它的 HTTP 401 提供原生重新登录提示，本集合不会通过解析错误文案猜测状态码或据此清除 grant。

同一入口为公开的 `DeepSeekSearchApiProvider` 和 `DeepSeekFetchApiProvider` 加入各自的可用性检查。每次实际操作在等待凭据前捕获配置、账号实例、发起路由与相关人工问题。严格解析器核对实际端点与完整 Search/Fetch 目的地对，再读取一次原生 grant。序列化、响应投影、重定向拒绝与取消保持原生 provider 的实现。两项注册都跟随入口生命周期，包括能力开关为 false 的情况。

适配器与搜索注册随 Loader 生命周期释放。重新启用另一个 `deepseek-account` 适配器或 `deepseek-official` 搜索注册器会产生原生重复注册错误。退出账号时的任务取消仍由原生账号生命周期负责，保留现有内部账号 id 后，其任务判断继续适用。

</details>

-----

<a id="verification"></a>
## 验证

```sh
pnpm exec vitest run packages/llm/aig-model/tests
```

测试加载真实 Cordis include 文档及原生 Loader、Agent loop、凭据 provider、授权服务、平台账号、模型 runtime 和 web runtime，只 mock 外部 HTTP 响应。它检查请求头与正文、显式目录、未登录与目标拒绝、HTTP 401 和 403 的区别及旧 token 处理、原生 Files 上传/缓存/清理、Files 路径逃逸、搜索拒绝、历史只读、普通及子任务续聊、真实摘要派发、取消和释放。这些测试证明客户端行为；生产网关接受请求和计量行为仍需要独立的已授权联调证据。

[web-api.spec.ts](tests/web-api.spec.ts) 使用同一组合验证独立 provider，包括省略配置、各自启用、准确 API 请求、权限拒绝不清除凭据、取消及动态配置变化。它不证明网关已经部署、账务已经结算或供应商账号级限额已经核实。

-----

<a id="further-exploration"></a>
## 进一步探索

[平台账号](../../credentials/aig-platform/README.zh.md) · [Messages 适配器](../llm-deepseek/README.zh.md) · [Messages 搜索](../../web/web-search-deepseek/README.zh.md) · [独立 API](../../web/web-deepseek-api/README.zh.md) · [LLM streaming](../../../docs/subsystems/llm-streaming.zh.md)

-----

<a id="model-experience"></a>
## 模型体验

### 已鉴权的会话请求

#### What the model sees

续聊切换路由时会加入原生模型选择提示，不改写旧消息。压缩在构造辅助请求前通过 `compaction/model-target` 解析容量和摘要目标，旧 BYO 摘要配置不能绕过平台策略。原生 Messages 适配器序列化选中的线模型 `model`、已装配消息 `messages`、工具定义、图片引用及可选原生请求扩展。鉴权与本地 provider 标签不进入模型输入。

#### Token effect

账号鉴权和目录发现不增加输入 token。使用量由选中的模型与原生请求内容决定；配置的输出上限按原生适配器定义限制每次请求。

#### KV Cache effect

变更 grant 或本地目录标签不会改变会话输入。原生序列化器负责可复用前缀。变更选中的线模型、请求选项或网关可能影响 provider 的缓存复用，本集合不承诺此类复用。

### 账号 Messages 搜索请求

#### What the model sees

原生搜索 provider 使用查询、独立搜索模型和原生网页搜索工具创建独立请求。本集合提供端点、账号鉴权和配置的输出/工具使用上限，不添加提示文本。搜索结果通过原生 web 服务返回调用方。

#### Token effect

账号搜索会发出独立模型请求，可能产生独立的模型与工具使用量。本集合不添加额外提示或重试请求；原生配置上限独立于会话输出上限生效。

#### KV Cache effect

搜索不会追加或改写会话请求前缀。每次搜索都有独立的原生请求；查询、搜索模型与搜索配置变化可能改变该请求可复用的前缀。缓存可用性仍由 provider 决定。

### 直接 Search 与 Fetch 请求

#### What the model sees

原生 Search API 将来源投影为 URL、非空标题与摘要，并在网关 `date` 有非空值时返回 `publishedAt`；date 为 null 或空串时省略 `publishedAt`。网关其他结果字段不加入模型的 web 结果。Fetch 返回请求的网页 URL 和 Markdown 正文；provider 给出的 `statusCode: 200` 不能证明目标站真实状态或最终 URL。错误在原生 provider 分类内保留网关的安全文案。

#### Token effect

每项操作使用一次直接 JSON 请求，不发辅助模型请求。结果可能通过现有工具进入后续会话请求，因此后续请求仍可消耗模型 token。Search/Fetch 费用与 UNKNOWN 状态归网关账务合同；桌面不按投影后的结果计算或推断费用。

#### KV Cache effect

API 调用本身不创建模型 prompt，也不改写已有会话前缀。后续加入来源或网页正文时，继续遵循原生工具与会话序列化规则。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- **部署事实必须明确** — 配置的目录是参考元数据，本包不探测远端 `/models`，也不证明已部署网关接受某个别名、Files 操作或搜索请求。发行必须验证真实端点与能力。
- **失效处理受原生合同约束** — 搜索 HTTP 401 提供原生重新登录提示，但没有用于清除捕获 grant 的带类型失败回调。模型请求只在带类型 401 传播到鉴权钩子时拒绝捕获的 grant；被原生内联图片恢复吸收的 Files 上传 401 不会独立清除它。平台账号保留原生生命周期。增加搜索失效处理需要经过批准的原生公开接缝。
- **独立 API 必须明确启用** — 两个 AIG 能力开关默认 false，官方注册器继续禁用。未显式启用时，Search 使用已配置的平台 Messages 端点，原生 HTTP 抓取继续可用。两项平台能力、授权、计量及结构化恢复指引完整前，共同界面选择入口保持不可用。
- **官方注册器冲突会失败** — 心织 profile 必须在原生 bundle 之后应用本 bundle，并保持账号与搜索替代注册唯一。更高层级用户配置可明确改变组合，届时须解决原生重复注册错误。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
