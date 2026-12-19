---
kind: upgrade-guide
description: "CredentialProvider implementations must support conditional deletion and return whether a record was removed."
---

# Credential deletion checks the current record atomically

English | [中文](guide.zh.md)

## Change

`CredentialProvider.deleteRecord` from `@deepseek-ai/dsh-credentials` accepts an optional synchronous predicate and returns `Promise<boolean>` instead of `Promise<void>`. It returns true only after committing a deletion, or false when the record is absent or the predicate declines. The predicate runs against the current record under the store's write exclusion, after reconciliation. Throwing rejects the operation without deleting the record.

Custom credential providers and test doubles must implement this behavior. Existing callers that only await unconditional deletion keep the same removal behavior. Account rejection uses conditional deletion so a delayed response cannot remove a replacement login committed by another process.

## Migration

1. Update every `CredentialProvider` subclass and structural test double to accept `predicate?: (current: CredentialRecord) => boolean` and return `Promise<boolean>` from `deleteRecord`.
2. Refresh the stored record and evaluate the predicate while holding the same exclusion used for modification. Preserve the record on false or an exception; skip the predicate when absent. Publish a deletion notification only after a real deletion. Separate `readRecord` and `deleteRecord` calls do not provide this guarantee.
3. Update callbacks explicitly requiring `Promise<void>` to await deletion without returning its boolean result.
4. Typecheck custom consumers and test a replacement credential committed while a conditional deletion waits for the writer lock. Verify that the replacement remains stored and no deletion notification is published. Ordinary matching, declined, absent, and throwing predicates must retain their documented outcomes.
