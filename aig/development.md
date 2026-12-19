# 心织开发、构建与CNB入口

本仓库保留 DeepSeek Harness 的原始历史、原生能力和许可。心织定制由平台接入、模型供应商、办公体验三个集合组成；原生架构、包接口和工具说明继续查阅上游文档。

## 开发与构建

从仓库根目录执行，Node 与 pnpm 版本以 [package.json](../package.json) 为准。安装使用 `corepack pnpm install --frozen-lockfile`，保留原生 workspace、依赖锁、构建与打包 hooks。

| 目的 | 原生入口 |
|---|---|
| 构建 | `corepack pnpm run build` |
| 类型检查 | `corepack pnpm run typecheck` |
| Lint | `corepack pnpm run lint` |
| 单元测试 | `corepack pnpm run test` |
| 文档检查 | `corepack pnpm run test:docs` |
| 桌面开发 | `corepack pnpm run dev:desktop` |

普通改动按实际影响选择原有检查，不默认运行全部测试。安装、签名、升级和真实供应商验证需要对应证据，不能由源码构建替代。当前采用版本只在 [upstream.json](upstream.json) 记录，准确提交由保留的官方标签解析。

## 协作

本仓库在 GitHub 上接受 Issue 与 PR；实际合并先在心织主仓库完成，并随正式版本同步。开发在分支进行。

插件包继续位于原生 `packages/*/*` 结构，自有 profile 与发行参数集中于 `aig/`。插件局部 README 和测试随代码 owner 维护；未实现的插件不创建占位包。

## 心织 profile

三个集合与桌面配置位于 aig/ 与三个心织包中。先把 [deployment.example.json](desktop/deployment.example.json) 复制到自己的非秘密部署文件，按 AUTH/MODL 实际服务填入 origin、路径与模型目录；示例值不对应线上服务，不填 token 或 Key。

原生构建完成后，可从根目录启动独立 Web 开发 profile：

```sh
node --import tsx/esm aig/scripts/run-profile.mjs --config /absolute/path/to/deployment.json --home /absolute/path/to/xinzhi-development -- --help
node --import tsx/esm aig/scripts/run-profile.mjs --config /absolute/path/to/deployment.json --home /absolute/path/to/xinzhi-development -- --dump-config
node --import tsx/esm aig/scripts/run-profile.mjs --config /absolute/path/to/deployment.json --home /absolute/path/to/xinzhi-development
```

`--home` 必须是自有绝对路径，避免与原生 DSH 数据混用。命令只修改子进程环境；配置中的开发 loopback HTTP 还需命令行 `--allow-loopback-http`，不用于正式发行。用户 profile 文件由原生初始化器仅在缺失时创建，重启不会覆盖已有设置。桌面私有入口使用独立的 desktop profile 和原生平台路径；这条 Web 开发命令不证明安装、更新或签名资格。

## 私有三集合打包

在匹配目标的原生主机上执行既有桌面 package 脚本，并显式传入三包。以下是 Apple Silicon 上的 unsigned 本地候选示例；`com.example.xinzhi-fixture` 只用于隔离测试，不是生产身份。先把配置变量替换为自己的绝对路径，部署 JSON 仍不得包含凭据。

```sh
XINZHI_DESKTOP_CONFIG_FILE=/absolute/path/to/deployment.json \
corepack pnpm run package:desktop:mac:arm64:unsigned \
  --builder-config aig/desktop/electron-builder.config.mjs \
  --executable-name 'DeepSeek Harness (AIG)' \
  --app-id com.example.xinzhi-fixture \
  --extra-workspace-package @deepseek-ai/dsh-aig-platform \
  --extra-workspace-package @deepseek-ai/dsh-aig-model \
  --extra-workspace-package @deepseek-ai/dsh-client-aig-office
```

macOS 图标由已有办公 SVG 生成：修改图标来源后执行 `node aig/desktop/generate-icon.mjs`，使用桌面已锁定的 sharp 和系统 iconutil 更新 `aig/desktop/icon.icns`。薄配置复制欢迎页 SVG，合并展示名与图标；私有入口的展示输入不改变产品安装名、appId 或真实数据目录。

Windows 品牌资源从[透明品牌资源](desktop/assets/README.md)维护，原生打包钩子自动从 SVG 生成目标独占的 PNG/ICO/BMP，派生资源不入 Git；`node aig/desktop/generate-windows-brand.mjs` 可单独预览。安装器、快捷方式、原生主窗口标题和卸载显示名为“心织”，内部 ASCII 可执行名和安装/数据身份不变。欢迎页在 Windows 使用不透明背景，默认跟随系统明暗，应用显式主题仍由原生 theme source 决定。

Beta 产品构建选择 [deployment.beta.json](desktop/deployment.beta.json)，其中省略模型输出、重试及 Search 数量覆盖，继承当前采用的官方默认值。历史验证报告中的低 token、零重试、少量结果仅属于该次计量测试，不能直接用作产品部署。已安装配置位于可执行文件旁的 `resources/aig/deployment.json`；临时诊断可在完全退出后备份并修改，再启动生效，但不应为测试 Stop 长期降低产品默认值。升级会按发行输入替换部署文件；验证记录绑定准确配置摘要，模型与平台自身限制仍适用。

Windows 打包使用较短的实际物理工作树，避免深层 `win-unpacked` 路径触发 Python/lxml 的 DLL 加载兼容限制。启用系统长路径支持不保证所有依赖加载器都兼容。发生此错误时用同一 runtime 对比短路径，再从短工作树完整重跑原生打包；复制制品后的单独 smoke 不能改写原完整 run 的失败。平台操作见[Desktop packaging](../apps/desktop/packaging/README.md)。

Intel Mac 和 Windows x64 分别使用已有的 `package:desktop:mac:x64:unsigned` 与 `package:desktop:win:x64:unsigned`，环境变量按所在 shell 设置；原生 host/target 检查仍生效，Linux 不能冒充目标主机。signed 构建继续由原平台 dotenv 提供身份和签名，不能传 `--app-id`。未选择三个额外输入时，缺包会由原生闭包拒绝，而不是公开发布私包或回退 registry。

这些命令不自动上传、合并稳定主线或发布 feed。

## 增量发行入口

新发行通过 `pnpm exec node aig/scripts/release-desktop.mjs plan|package|upload` 显式选择渠道、版本和平台，plan只输出输入，package使用原生构建，upload仅在具体发布授权后按binaries/feed两阶段执行；旧平台验证入口保持。

受邀首批Beta在同一命令追加 `--invited-manual`，仅限Mac arm64及Windows x64。例如 `pnpm exec node aig/scripts/release-desktop.mjs package --channel beta --version 0.1.0-beta.1 --target win-x64 --invited-manual --deployment aig/desktop/deployment.beta.json`；Mac改为 `--target mac-arm64`。构建前可追加 `--check` 核本机工具链。使用原生unsigned打包，不读取签名硬件；Windows仍需原平台dotenv中的策略设置，GUI验收仍须核实独立appData。完成记录与安装文件位于目标的unsigned-artifacts目录，不能直接使用旧内部版本包替代。获准上传时同样追加该标记且只选binaries阶段，无自动feed；上传配置的安装ID须与Beta包一致，完成记录不代表公网或平台安装已验。
