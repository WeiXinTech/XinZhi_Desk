---
description: "XinZhi account policy over the native provider: restricted inference destinations, the configured personal quota page, and the safe user and organization profile."
kind: "package-bundle"
---

# @deepseek-ai/dsh-aig-platform

English | [中文](README.zh.md)

## Summary

This private policy layer runs over the native account provider instead of replacing it. It restricts the account grant to the deployment's inference destinations, publishes the configured personal quota page, and reads the display-safe user and organization. The native provider keeps PKCE, credentials, cancellation, sign-out, and every `account/*` Remote.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### Activation

The XinZhi launcher enables the native `deepseek-account` row with the deployment's platform origin, inference origin, and desktop identity, then inserts this layer with the same origins plus the inference paths and personal quota page. The profile loads both rows in that order.

### Deployment fields

`platformOrigin` and `inferenceOrigin` are the only account and inference origins. `inferencePaths` lists the canonical paths and terminal `/*` subtrees the account grant may reach. `usageUrl` is the same-origin personal quota page, defaulting to `/credits`. `desktopPlatform` identifies the desktop shell for platform clients; `allowLoopbackHttp` is limited to development fixtures.

<a id="understand-the-implementation"></a>
## Understand the implementation

### Inference destinations

`resolveInferenceToken` accepts the complete resource set of one operation, refuses the call unless every resource matches an allowed path, and then resolves the native token once. `rejectToken` forwards the exact rejected grant to the native provider, which owns credential removal.

### Profile and quota

`getAigProfile` reads `/auth/desktop/profile` with the captured platform session and returns only display-safe user and organization fields. The `aigAccount/getUsageUrl` Remote publishes the configured personal quota page so clients do not guess a path.

### Wallet and notifications

Wallet balances, bonuses, top-ups, and account notifications are not used by this layer. The native entry points stay available but the XinZhi client does not render or call them.

<a id="further-exploration"></a>
## Further Exploration

- [Native account provider](../../account/deepseek-account/README.md) owns login, credentials, and Remote operations.
- The XinZhi desktop deployment schema defines the deployment inputs and profile order.

<a id="model-experience"></a>
## Model Experience

None, as the layer only resolves credentials and destinations and adds no model-visible input.

#### KV Cache effect

No model request prefix changes.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Organization switching is not supported: the account shows the organization of the current grant; multi-organization support needs a platform contract and a client affordance.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
