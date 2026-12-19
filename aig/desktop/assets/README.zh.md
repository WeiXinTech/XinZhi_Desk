# 心织透明品牌资源

[English](README.md) | 中文

`xinzhi-mark.svg` 保留已有蓝橙交织图形，用透明 mask 替代奶白底和交叉处的实色描边。`xinzhi-mark-dark.svg` 使用相同图形和适合暗底的配色；两个 PNG 保留真实 alpha。欢迎页按有效明暗主题选择对应 SVG，图形展示区域为120×120。

在安装了项目依赖和 Microsoft YaHei 字体的 Windows 上执行 `node aig/desktop/generate-windows-brand.mjs`，在 `apps/desktop/.desktop-build/targets/win-x64/xinzhi-brand/` 生成512px透明 PNG、多尺寸 `xinzhi.ico` 和安装器的1×/2×明暗 PNG；可选输出目录参数用于单独预览。打包会从已跟踪 SVG 自动生成这些文件，派生位图不入 Git。安装器沿原有600×196区域绘制更大的图形与“心织”名称；打包时在原生编译/签名准备完成后，仅把这些品牌资源转为目标目录中的 BMP。原生打包/签名/更新钩子保留。

Windows 使用“心织”产品名、快捷方式和卸载显示名，内部 ASCII 可执行名、appId、用户目录及更新身份保持。macOS 继续使用现有 `icon.icns` 与“未心-心织”系统展示名；本生成器不改写它。
