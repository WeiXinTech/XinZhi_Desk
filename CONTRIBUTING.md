# Contributing to XinZhi Desktop

English | [中文](CONTRIBUTING.zh.md)

Thank you for helping improve XinZhi Desktop. This repository is the public source mirror; the primary XinZhi repository remains the maintenance and merge point.

## Issues and pull requests

- Use the GitHub issue forms for bug reports and feature proposals. Search existing issues first and include a minimal reproduction or the use case you want to support.
- Pull requests are welcome for focused changes. Base the branch on the current `main`, keep unrelated work out, and link the relevant issue.
- GitHub is the public intake point. A maintainer reviews accepted changes and performs the real merge in the primary XinZhi repository, then mirrors the result here with the next formal release. GitHub pull requests are not merged directly.
- Never include credentials, access tokens, personal information, internal links or task identifiers, internal acceptance or deployment records, or unredacted logs.
- Follow [aig/development.md](aig/development.md) and [AGENTS.md](AGENTS.md) for build, test, style, and documentation expectations. Describe what you tested and what you did not test.
- Use the [pull request template](.github/pull_request_template.md) to describe the change.

## Formal release synchronization

A formal release means a version whose version number is formally advanced. After its packages are built, publicly released, and independently verified, update `main` with the following fixed process:

1. Start the release work from the current `main`. Never reintroduce a pre-cleanup branch, old tag, or old object history into the public repository.
2. In the primary XinZhi repository, complete the release verification and review for the exact source revision, and make the release commit a fast-forward descendant of the current public `main`.
3. Fast-forward the primary `main` to that commit: `git merge --ff-only <release-commit>`. Do not squash, rebase, force-push, or create a new initial commit for a later release.
4. Push the same commit to both `main` branches, then compare their commit IDs and confirm that the GitHub repository contains only `main` and this history.
5. Do not push development branches, old tags, or internal materials. Keep acceptance and deployment evidence in the internal repository.

The one-time history cleanup for the `0.3.0-beta` snapshot is complete. Later releases continue from the same clean `main` history.
