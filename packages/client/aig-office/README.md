---
description: "XinZhi branding, office-oriented assistance, and compact account identity for users composing the XinZhi Desktop profile."
kind: "package-bundle"
---

# @deepseek-ai/dsh-client-aig-office

English | [中文](README.zh.md)

## Summary

Use 心织 智能空间 for research, writing, analysis, documents, and coding in the same workspace. This layer supplies the 心织 name and mark, an office-oriented default persona, and a compact account menu with user and organization identity. The XinZhi distribution composes it with its platform and model layers. It also owns the session-health projection, configurable session-status colors, and the plugin-owned todo context-menu action. Stored model configuration and API Keys remain with their native owners; active model routes follow the model collection’s platform policy. Permission and safety settings retain their native owners.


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

The private XinZhi distribution includes this bundle after its base, web, platform, and model layers. Profile and user patches follow the bundled defaults. The [application profile owner](../../boot/app-boot/README.md) defines layer loading and user configuration; the XinZhi desktop packaging entry owns the distribution entry path.

### Account and settings

Desktop account actions use the installed version from the optional native application carrier, falling back to compiled `DSH_CLIENT_VERSION` for older carriers and Web. The bundled dsh/plugin versions remain independent technical metadata. The [Desktop owner](../../../apps/desktop/README.md) defines that read-only carrier.

The XinZhi distribution requirements for model restrictions, the account-menu email action, and the Personal quota link are defined by the XinZhi desktop profile; the package behavior below describes its existing interfaces.

The Desktop account menu opens native Settings, starts browser sign-in, and signs out through the native account controller. The signed-in account section shows the current user and organization. A failed identity query leaves the stored credential state intact and offers an explicit retry; entering Settings also refreshes the identity once.

Sign-out uses one confirmation after the native running-task query. A query failure retains the native warning that signing out may interrupt account tasks. Cancel closes the confirmation without signing out. A failed sign-out stays in the same confirmation for retry. Closing an active login cancels its current attempt; an admitted credential commit cannot be dismissed midway.

The bundle disables model configuration and API Key editing and shadows the public `settings.action/open-document` cell with an empty occupant. Native preset selection and its read-only composition viewer remain available, together with Cordis cards and runtime controls. Permission controls, conversation presentation and themes retain their native settings. No automatic model onboarding blocks the welcome window’s local-view choice. Successful account login does not initialize or rewrite the selected default model. Account quota errors retain their native classification. The office UI performs no balance, bonus, or bonus-acknowledgement queries and shows no wallet controls.

Feedback invokes the office collection’s fixed `aigOffice/composeFeedback` Remote action. The Host asks the system mail application to compose a draft to `feedbackEmail` (default `operation@weixintech.com`) with the public subject 心织意见反馈. Users write and send their own message. No identity, device details, credentials, conversation, log, body or attachment is prefilled. The result never claims mail was sent; the dialog also offers recipient copying when opening fails or a mail account is unconfigured. `contactFormUrl` remains accepted for compatibility and is no longer opened. Personal quota opens the platform provider’s validated first-party Web fees URL without appending credentials or identity. Web authentication and organization selection remain with the existing Web application; desktop login is not implicit Web SSO.

Terminal failures and model-retry details use this collection’s public `conversation.chat.node` occupants. `ACCOUNT_SIGN_IN_REQUIRED` points to XinZhi sign-in in both languages; codes and persisted messages remain unchanged. AUTH diagnostics are hidden behind account guidance, quota and interruption notices retain their meanings, and unknown safe server messages remain visible. Retry countdowns only display the recorded schedule: these renderers dispatch no requests, clear no grants, and restore the native occupants when unloaded.

### Brand and persona

The sidebar and conversation hero display the same 心织 mark as AIGWeb. The visible name is 心织; its full accessible product name is 心织 智能空间. Branding uses public slots and is available independently of account services. English and Chinese copy belong to the office locale dictionaries. The sign-in dialog places 心织 on a separate centered heading and shows the publisher 重庆未心科技有限公司 below its description in every authorization state.

The standard mode's default persona emphasizes office work while retaining tool use and coding. Other native modes and their selection UI retain their original behavior. Later profile and user overlays take precedence. The bundle supplies no preference migration, no independent account store, and no tool or permission replacement.

The bundle retains native `FEEDBACK_ONLY` Session export: explicit feedback releases the conversation-log prefix through that feedback to the DeepSeek Harness collector by default. Ordinary activity does not trigger Session upload. Desktop product telemetry and product analytics remain disabled. Session persistence and explicit profile or user upload settings remain native; `DSH_TELEMETRY_OTLP_URL` can select another collector when a replacement is ready.

-----

<a id="understand-the-implementation"></a>

## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The patch disables the official brand and account UI rows, inserts this package's browser entry, and replaces the web persona prefix. The Host publishes only the validated public feedback email. Its generated Remote accepts no destination, body or command. The locked cross-platform `open` dependency receives a constructed mailto URI without shell interpolation; native window protocol handling is unchanged. The native account controller continues to own login, cancellation, task-impact queries, and credential removal. The platform collection supplies the token-free user and organization projection. The Desktop client mounts the platform and office collections’ generated Remote contributions through the public `remote.$mount` API before registering the account surfaces; the account scope owns its unmounting, independently of the brand slots.

The account view subscribes to native watch frames and fences each identity request to that account generation. Concurrent refreshes share one request. Logout, a newer watch frame, or plugin disposal prevents an older response from publishing. The renderer converts stable observables into component selector hooks; components receive typed props and native primitives. Slot registration, subscriptions, and the account stream follow their declaring or injecting scope's lifetime.

The include plugin replaces a matched row's entire configuration object. The office bundle sets the global `personaPrefix` and the standard preset's scoped introduction, which otherwise shadows that global default. The standard override is generated from the adopted public `@deepseek-ai/dsh-web-app/presets/standard.patch.yml` export, changing only its initial persona introduction. Native tools, expressions, suffix and safety configuration remain intact; other presets remain unchanged. User patches apply later. The [system-prompt owner](../../core/system-prompt/README.md) defines prompt assembly.

After adopting upstream changes or editing the office prefix, run `pnpm --filter @deepseek-ai/dsh-client-aig-office run generate:preset-defaults` and review the generated override. Packing checks that it still matches its sources and rejects an unexpected native introduction instead of guessing a replacement.

| Source | Responsibility |
|---|---|
| [cordis.patch.yml](cordis.patch.yml) | Office defaults and browser row composition |
| [preset-defaults.patch.yml](preset-defaults.patch.yml) | Generated standard persona with the adopted native capabilities |
| [scripts/generate-preset-defaults.ts](scripts/generate-preset-defaults.ts) | Source-derived preset generation and packing check |
| [src/client/index.ts](src/client/index.ts) | Declaration-aware branding and native account operations |
| [src/client/account-state.ts](src/client/account-state.ts) | Safe identity publication and request lifetime |
| [src/client/locales.ts](src/client/locales.ts) | English and Chinese product copy |
| [icon.svg](icon.svg) | The existing XinZhi vector mark |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Client package map](../README.md) — browser feature ownership and extension rules.
- [UI slots](../ui-slots/README.md) — declaration and occupant lifetimes.
- [Native account provider](../../account/deepseek-account/README.md) — sign-in, cancellation, and sign-out operations.
- [System prompt](../../core/system-prompt/README.md) — persona and runtime context assembly.

-----

<a id="model-experience"></a>
## Model Experience

### Office system prompt

#### What the model sees

The bundle supplies the prefix template below to the native system-prompt owner. The account components and brand assets add no model input. Native runtime context, tool descriptions, and later user configuration remain with their existing owners.

##### Persona prefix template

```markdown
You are 心织, an intelligent workspace powered by the {{model}} model. Help users complete office work such as research, writing, analysis, and creating useful documents. Use the available tools when useful, including writing, running, and debugging code when the task requires it.
```

#### Token effect

The office prefix replaces the web default prefix. Its length is fixed apart from the model name; it adds no account, organization, or credential data to the prompt.

#### KV Cache effect

Selecting this persona changes the leading prompt text. Repeated requests with the same effective prompt retain the normal provider-dependent cache behavior; this package makes no cache-reuse guarantee.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Account UI activates only in the Desktop renderer and requires both native account RPC and the platform collection's safe profile RPC. Branding remains available without them.
- The package is one layer of the private XinZhi distribution. It does not supply standalone platform deployment or model configuration.
- The native plugin-management page remains unavailable, including its non-model settings.
- Personal quota requires a received native account view and a reachable, correctly configured Web fees destination. Browser login may be required separately.
- Slot occupants must remain unique. Re-enabling the official brand or account UI alongside this bundle creates conflicting occupants.
- The logo uses its existing fixed brand colors; surrounding components use the active native theme tokens.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
