---
description: "XinZhi account model routing and independent native DeepSeek search."
kind: "package-bundle"
---

# @deepseek-ai/dsh-aig-model

English | [中文](README.zh.md)

## Summary

Provide platform-only chat and web search while retaining native streaming, Files, tools, and reasoning controls. The XinZhi launcher composes this layer with the platform and office collections and requires explicit deployment facts. Stored BYO keys, endpoints, configuration and history remain intact, but cannot supply an active model route in this distribution.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Verification](#verification)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### Install into a profile

The [XinZhi profile launcher](../../../aig/scripts/run-profile.mjs) and [Desktop bootstrap](../../../aig/desktop/runtime.mjs) select this installed bundle with the platform and office collections. They compose native base and web layers first, then the three XinZhi layers. Use the private distribution's launcher and an explicit deployment document; this private package has no public npm installation promise.

### What you get

The provider displays **心织**, its catalog models display **自动路由模型**, and the internal id remains `deepseek-account`. The search entry, `@deepseek-ai/dsh-aig-model/search`, supplies platform-only search. Its native provider id `deepseek-official` identifies the existing search route; it does not select an official account endpoint.

`cordis.patch.yml` is the collection's bundle patch. Apply it after the native product bundles and before profile and user overlays. It disables native account, BYO and search registrars, inserts `aig-model` and `aig-search`, and configures the platform default for conversations and summaries. A lifetime-owned LLM route policy also filters catalogs and rejects non-platform execution after overlays or reloads. Historical reads append no selection. An empty Session without a pending or logged selection follows the native current default, including live configuration changes after creation. Before image capability checks and prompt admission, ordinary Sessions use the native selection command; in-process children use native `installModelSelection`. A new child uses its validated options before its own first request header; continuation and restore use its own latest header, excluding inherited parent headers. Adapter-defaulted reasoning effort remains a live default rather than becoming an explicit selection. The native model-change notice preserves attribution of earlier turns. Login does not rewrite a model choice or key.

The bundle disables the native `session-log-deepseek` contribution by default: model requests carry their necessary Messages input without an additional copy of the local Session event log. The shared extension registry and user overlays remain available; a user can explicitly choose a different Session-log policy above this bundle.

The XinZhi launcher validates a non-secret deployment document before boot and exposes it to these patch expressions through `DSH_XINZHI_DESKTOP_CONFIG`. The model and search entries read that document's `model` and `search` objects; the bundle's `agent-default-model` patch reads `defaultModel`. Missing deployment facts must stop XinZhi startup. Do not add official endpoint or model catalog fallbacks for the account route.

The deployment document supplies these model and search sections. The domains and aliases illustrate configuration and must be replaced with verified deployment facts; the complete document also requires the platform policy, schema version, and selected default model described by the [deployment validator](../../../aig/desktop/deployment.mjs).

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

The corresponding platform policy must allow the actual `/v1/messages`, `/v1/files`, `/v1/files/*`, and `/gateway/search/v1/messages` paths on the explicit inference origin. An exact Files path and its descendant rule are both required. Different deployed prefixes require matching policy entries. Model `baseURL` follows the native convention: append `/v1` unless its path already ends in `/v1`, then use `/messages` and `/files`. Search `aig.baseURL` already includes the API version path; the native provider appends `/messages`.

### Model configuration

`baseURL` and a non-empty `models` catalog are required. A catalog row needs only its wire `id`; optional `name`, `description`, `contextWindow`, `maxTokens`, image capabilities, and history update capabilities have the native schema. Declare capabilities only when the gateway supports them. Discovery returns these public aliases as 自动路由模型 even while signed out and performs no network request. `defaultModel` chooses the migration target and must belong to the catalog; an omitted or empty value uses its first entry. The server still authorizes each actual call.

The remaining request options use the native Messages configuration, including thinking, reasoning effort, image limits, Files expiry and cleanup, idle timeout, and retry policy. A request snapshots its endpoint and catalog together. A volatile retry-policy change atomically updates the registration for subsequent calls; it does not mutate a call already prepared.

### Search configuration

`aig.baseURL` and `aig.model` are required. `aig.apiVersion`, `aig.maxTokens`, and `aig.maxUses` use the native protocol defaults and validation. Search options are captured once for each operation.

The original top-level search fields remain accepted for stored-configuration compatibility, but are never used for dispatch or credential resolution. The initiating Session's latest `request/context` determines the route:

| Initiating context | Destination and authentication |
| --- | --- |
| `provider: deepseek-account` | Explicit `aig` endpoint and account grant only |
| Another provider, or no initiating Agent | Reject before resolving any key or dispatching HTTP |

An account search with a missing grant or unapproved destination fails before HTTP dispatch. It cannot use the top-level user key as a fallback. An unrelated signed-in Session does not authorize agentless search. No failure falls back to an ambient key, endpoint, or official default.

These fields are plugin Config values backed by native volatile references. This collection creates no separate Settings namespace. Preserve the stable `aig-search` Cordis entry id in later profile revisions; the bundle layer does not overwrite higher-priority values for that entry.

### Independent Search and Fetch APIs

Omitting `search.aig.api` keeps both independent APIs disabled and preserves the Messages search configuration. To configure them, supply an explicit `search.aig.api.baseURL`, such as `https://gateway.example/v1/tools`, on the platform inference origin. Both derived `/search` and `/fetch` paths must be authorized; the deployment validator requires an exact policy entry for each, even when only one capability is enabled. The page URL inside a Fetch body is content for the gateway, never a destination authorized to receive the desktop grant.

`searchEnabled` and `fetchEnabled` each default to `false`. An opt-in makes its registered provider available; it does not change `web.searchProvider` or `web.fetchProvider`. Controlled validation selects `deepseek-search-api` and `deepseek-fetch-api` explicitly. Disabling or removing a selected provider produces the native unavailable or missing error without selecting a replacement. `count` defaults to 10 and accepts integers from 1 through 50; the request's smaller result limit wins. `sendOriginalQuestion` defaults to true: Search supplies the latest human question to the native whitespace and 128-character Unicode bound; false omits it. The native Search request sends `need_content: false` and no inferred localization. Fetch sends only `{ "url": "..." }`.

Both operations require the initiating Session's account route and one AIG grant authorized for the complete API destination pair. A missing grant or denied destination throws before dispatch instead of selecting native API-key authentication. The gateway separately validates `search:use` and `fetch:use`; the desktop does not inspect an opaque token for scopes. Fetch scope rejection preserves the grant and displays the gateway's fixed message so the user can follow the existing authorization flow. It neither clears other permissions nor retries, changes providers, or initiates login automatically.

The official `web-deepseek-api` registrar remains disabled. Its settings controller addresses the official namespace and edits both selectors together, so this collection does not expose that common switch. The public provider classes expose typed `formatError` diagnostics. This collection preserves the server error name/type and code, supplies XinZhi sign-in guidance only for HTTP 401, and retains the server message for scope, quota, limit, and service failures. Transport failures remain uncertain without automatic replay. Enabling a user-facing common switch still requires both gateway capabilities, their disabled and permission outcomes, and metering; do not infer those outcomes by rewriting error strings.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The model entry injects `llm` and `aigPlatform`; search injects `web` and `aigPlatform`. Optional native attachment, filesystem, request extension, Settings, Agent, and credential services keep their existing contracts.

| Source | Responsibility |
| --- | --- |
| [Bundle patch](cordis.patch.yml) | Disable the replaced registrars, insert both Host entries, and supply the lower-priority default model |
| [Model entry](src/index.ts) and [Files delegation](src/files.ts) | Use the native adapter and store with account authentication and exact destination checks |
| [Search entry](src/search.ts) | Restrict Messages search and independently gated JSON Search/Fetch providers to active platform requests |

`resolveAigAuth` authorizes the exact Messages and Files destinations through `ctx.deepseekAuth` after the policy layer accepts them, so only the account credential bound to the deployment is released. No account credential is read directly from a settings object, environment key, or browser storage. `registerRoutePolicy` restricts the whole runtime to catalogued platform models, and compaction resolves its target from the configured platform summarization pair. HTTP redirects remain prohibited by the native transports.

Native request errors reaching `auth.onRequestError` retain their status and failure details. A typed `LlmError` carrying HTTP 401 maps to `ACCOUNT_TOKEN_INVALID` and rejects the captured token through the native generation check; an older failed request cannot clear a replacement login. Native Files upload recovery can wrap an upload failure and continue with inline images before this hook runs, so an isolated upload 401 does not guarantee grant invalidation. HTTP 403, rate limits, and server failures retain the grant. Only a native quota failure carrying HTTP 402 maps to `ACCOUNT_QUOTA`; an in-band quota classification without that status remains the native `QUOTA` failure.

The public `DeepSeekAdapter` is assembled with the native attachment, extension, attribution, and retry hooks. Its native `DeepSeekFileStore` receives a fetch wrapper that validates each final, URL-normalized destination against both the operation’s captured Files root and the platform policy. Each explicit connection delegates to a native store bound to that root; concurrent operations cannot replace one another’s root. This includes list pagination, upload, and deletion. It rejects resource escapes caused by server-returned file ids before dispatch, while preserving native upload reuse, expiry, quota cleanup, cancellation, and redirect handling. There is no second Files implementation.

Search registers the public `DeepSeekSearchProvider` with an account-aware options resolver. It retains the native non-streaming request, web-search tool, citation parser, Session request event, abort behavior, and errors. The public search provider does not expose typed HTTP status in a rejection hook; its HTTP 401 supplies native sign-in guidance but this collection does not infer a status from error text or clear a grant on that basis.

The same entry wraps the public `DeepSeekSearchApiProvider` and `DeepSeekFetchApiProvider` with capability availability checks. Each actual operation captures its settings, account instance, initiating route, and relevant human question before awaiting credentials. The strict resolver checks the actual endpoint and the complete Search/Fetch destination pair, then reads one native grant. Native serialization, response projection, redirect rejection, and cancellation remain in their owning providers. Both registrations follow the entry's lifetime, including when their capability flags are false.

Adapter and search registrations dispose with their Loader lifetimes. Re-enabling another registrar for `deepseek-account` or `deepseek-official` search produces the native duplicate-registration failure. Account sign-out task cancellation stays in the native account lifecycle; retaining the existing internal account id makes its task predicate applicable.

</details>

-----

<a id="verification"></a>
## Verification

```sh
pnpm exec vitest run packages/llm/aig-model/tests
```

The suite loads real Cordis include documents and the native Loader, Agent loop, credential provider, authorization, platform account, model runtime, and web runtime. Only external HTTP responses are mocked. It checks request headers and bodies, the configured catalog, signed-out and destination rejection, HTTP 401 versus 403 and stale-token handling, native Files upload/cache/cleanup, Files path escapes, search rejection, inert historical reads, ordinary and child continuation, actual summary dispatch, cancellation, and disposal. These checks establish client behavior; production gateway acceptance and accounting need their own authorized integration evidence.

[web-api.spec.ts](tests/web-api.spec.ts) exercises the independent providers through that same composition, including omitted configuration, separate opt-ins, exact API requests, scope rejection without credential invalidation, cancellation, and live settings changes. It does not establish gateway deployment, billing settlement, or account-level supplier quotas.

-----

<a id="further-exploration"></a>
## Further Exploration

[Platform account](../../credentials/aig-platform/README.md) · [Messages adapter](../llm-deepseek/README.md) · [Messages search](../../web/web-search-deepseek/README.md) · [Independent APIs](../../web/web-deepseek-api/README.md) · [LLM streaming](../../../docs/subsystems/llm-streaming.md)

-----

<a id="model-experience"></a>
## Model Experience

### Authenticated conversation requests

#### What the model sees

A route change at continuation adds the native model-selection notice. It does not rewrite earlier messages. Compaction resolves both capacity and summary targets through `compaction/model-target` before constructing an auxiliary request; configured BYO summary targets cannot bypass the platform policy. The native Messages adapter serializes the selected wire `model`, assembled `messages`, tool definitions, image references, and optional native request extensions. Authentication and the local provider label are outside model input.

#### Token effect

Account authentication and catalog discovery add no input tokens. The selected model and native request content determine usage; configured output limits bound each request as defined by the native adapter.

#### KV Cache effect

Changing a grant or the local catalog label does not change conversation input. The native serializer owns reusable prefixes. Changing the selected wire model, request options, or gateway can affect provider cache reuse, which this collection does not promise.

### Account Messages search requests

#### What the model sees

The native search provider creates an independent request from the query with its own search model and native web-search tool. This collection supplies the endpoint, account authentication, and configured output/tool-use bounds without adding prompt text. Search results reach the caller through the native web service.

#### Token effect

An account search uses a separate model request and may incur separate model and tool usage. This collection adds no extra prompt or retry request; the configured native limits apply independently of the conversation's output cap.

#### KV Cache effect

Search does not append to or rewrite the conversation request prefix. Each search has an independent native request; query, search model, and search configuration changes can alter that request's reusable prefix. Cache availability remains a provider property.

### Direct Search and Fetch requests

#### What the model sees

The native Search API projects sources with URL, non-empty title and snippet, and `publishedAt` when the gateway's `date` has a non-empty value; a null or empty date omits `publishedAt`. Other gateway result fields are not added to the model's web result. Fetch returns the requested page URL and its Markdown body; the provider's `statusCode: 200` does not establish the target site's actual status or final URL. Errors retain the gateway's safe message inside the native provider error.

#### Token effect

Each operation uses one direct JSON request without an auxiliary model request. Results may enter a later conversation request through the existing tools, so that request can still consume model tokens. Search/Fetch fees and UNKNOWN outcomes belong to the gateway's billing contract; the desktop neither calculates nor infers them from the projected result.

#### KV Cache effect

The API call itself does not create a model prompt or alter an existing conversation prefix. Later inclusion of sources or page content follows the native tool and conversation serialization rules.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Deployment facts are explicit** — the configured catalog is advisory metadata, and this package does not probe a remote `/models` endpoint or establish that the deployed gateway accepts an alias, Files operation, or search request. A release needs actual endpoint and capability validation.
- **Invalidation follows the available native contract** — a search HTTP 401 reports native sign-in guidance without a typed failure callback for clearing the captured grant. Model requests reject the captured grant only when a typed 401 reaches the authentication hook; a Files upload 401 absorbed by native inline-image recovery does not independently clear it. The platform account retains its native lifecycle. Adding search invalidation requires an approved public native seam.
- **Independent API activation is explicit** — both AIG capability flags default to false and the official registrar remains disabled. Without an opt-in, Search uses the configured platform Messages endpoint and native HTTP fetch remains available. The common UI selector stays unavailable until both platform capabilities, authorization, metering, and structured recovery guidance are complete.
- **Official registrar collisions fail** — the XinZhi profile must apply this bundle after native bundles and keep its account and search replacements unique. Higher-priority user configuration can explicitly alter that composition and must resolve any native duplicate error.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
