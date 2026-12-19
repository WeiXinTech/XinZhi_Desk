# XinZhi Desktop

English | [中文](README.zh.md)

XinZhi Desktop is a desktop client for everyday office work built on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH). It keeps DSH's plugin-based agent runtime and adds the XinZhi account, model routing, office presets, desktop integration, and the built-in **XinZhi Interface** plugin (branding, account surfaces, session-status colors, context-menu options, and the todo state).

This repository is the public source for the XinZhi desktop client. Development happens on branches. The primary XinZhi repository remains the main maintenance point, and formal releases are mirrored here.

## Upstream

The adopted upstream tag is `dsh-v0.3.0-rc.4`; see `aig/upstream.json`. Upstream documentation remains in `docs/`.

## Development

Install dependencies with `pnpm install`, build with `pnpm run build`, and run the relevant type checks and focused tests for the packages you change. The repository's engineering guides remain the working reference.

## Release

The current public Beta is `0.3.0-beta` for macOS (Apple silicon) and Windows 64-bit. Download it from [the XinZhi download page](https://beta-app.weixintech.com/aigongzuotai/desktop). This build uses fixed self-signed identities; macOS is not notarized by Apple. It is built on DSH `dsh-v0.3.0-rc.4` and bundles xinzhi-cli and the xinzhi Skill `0.1.2`.

## Community and support

Issues and pull requests are welcome. Pull requests are received here; an accepted change is merged first by a maintainer in the primary XinZhi repository and mirrored back with the next formal release. See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution and release synchronization rules.

## License

- XinZhi original code and plugins: Apache License 2.0 (`LICENSE`).
- XinZhi documentation and skill text: CC-BY-4.0 (`LICENSE-CC-BY-4.0`).
- Upstream DSH and third-party components retain their own licenses; see `LICENSE-UPSTREAM-MIT`, `THIRD_PARTY_NOTICES.md`, and package license files.
