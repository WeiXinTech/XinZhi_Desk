---
kind: upgrade-guide
description: "XinZhi Desktop pauses BYO model configuration and uses platform models for conversation and search."
---

# XinZhi Desktop uses platform models

English | [中文](guide.zh.md)

## Change

This change affects the private XinZhi Desktop distribution, not the default DeepSeek Harness profile. Previously, saved BYO providers and keys could supply conversation and search requests. XinZhi now exposes 自动路由模型 through its platform account, including in-process child tasks and summaries. Model configuration, Key entry and ordinary configuration-file, plugin-management and preset-selection entry points are closed. Existing keys, endpoints, configuration and history remain stored.

Welcome offers sign-in or local viewing for this launch. An old API Key no longer skips Welcome; stored platform authentication does. Feedback opens a user-authored mail draft instead of the official form; Personal quota keeps the validated first-party Web destination.

## Migration

1. Keep the existing XinZhi data and profile directories. Install the new XinZhi package without copying official Harness credentials or deleting old model settings. Stable paths are defined by the XinZhi desktop packaging configuration.
2. Sign in with the XinZhi platform account before making model calls. “Sign in later” permits local viewing and does not permanently complete onboarding or authorize a paid request.
3. Open an old conversation to inspect it without changing its log. On continuation, XinZhi uses native model selection to route new work through the platform and current organization’s quota; previous turns keep their original attribution.
4. Confirm that the model menu offers 自动路由模型, model settings and Key entry are absent, and Feedback offers `operation@weixintech.com` with no prefilled private data. No message is sent automatically. Native disable-all recovery remains available; it does not automatically restore the XinZhi collections.

Source or package rollback does not establish support for downgrading user data. Preserve backups and complete the separate old-package update and recovery acceptance before release.
