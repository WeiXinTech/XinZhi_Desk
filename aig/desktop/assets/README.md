# XinZhi transparent artwork

English | [中文](README.zh.md)

`xinzhi-mark.svg` retains the existing blue and orange weave. A transparent mask replaces the cream background and crossing stroke. `xinzhi-mark-dark.svg` uses the same geometry with dark-surface colors; both PNGs retain alpha. Welcome selects the SVG for its effective theme and displays it in a 120×120 area.

On Windows with project dependencies and Microsoft YaHei fonts, run `node aig/desktop/generate-windows-brand.mjs` to generate 512px transparent PNGs, multi-size `xinzhi.ico`, and 1×/2× light/dark installer PNGs in `apps/desktop/.desktop-build/targets/win-x64/xinzhi-brand/`; an optional output-directory argument selects a separate preview. Packaging generates these files automatically from the tracked SVGs. Generated rasters stay outside Git. The installer draws a larger mark and “心织” inside its existing 600×196 region. After native compilation and signing preparation, packaging converts only these brand resources to target-owned BMPs. Native packaging, signing and update hooks remain active.

Windows uses “心织” for the product, shortcut and uninstall display names. The ASCII executable name, appId, user directories and updater identity remain stable. macOS keeps its existing `icon.icns` and “未心-心织” system display name; this generator does not rewrite them.
