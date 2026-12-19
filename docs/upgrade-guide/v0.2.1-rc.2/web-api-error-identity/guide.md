---
kind: upgrade-guide
description: Search and Fetch HTTP failures expose provider error identities instead of always using WEB_PROVIDER_ERROR.
---

# Search and Fetch error identities

English | [中文](guide.zh.md)

## Change

The public `DeepSeekSearchApiProvider` and `DeepSeekFetchApiProvider` retain a non-empty HTTP response error `code` and `name`, using `type` when no name is supplied. Previously every HTTP failure used `WebError` and `WEB_PROVIDER_ERROR`. Consumers that compare only those values can miss provider-specific failures. Transport and malformed-response failures keep `WEB_PROVIDER_ERROR`; cancellation keeps `WEB_ABORTED`.

## Migration

1. Keep handling failures as `WebError`, and tolerate unknown `error.code` values as required by the web service. Do not decide whether to retry by parsing diagnostic text.
2. Account integrations can set the public provider option `formatError(DeepSeekWebFailure)` to provide their own diagnostics from validated failure facts. The formatter does not change credentials, dispatch, cancellation, or machine identity. Without it, official recovery guidance remains.
3. Verify one structured HTTP rejection and one transport failure through the consuming tool. Confirm the provider identity reaches tool-result metadata and the request is dispatched once. No stored configuration or Session-data migration is required.
