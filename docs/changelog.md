# 0.0.1

- Add one-command identity setup for npm, Tauri, Cargo, the CLI and publishing.
- Share the oli desktop settings, local preview, read-only interfaces and WebP captures.
- Pin the development toolchains and check manifests, local links, browser behavior and macOS builds in CI.

- Add configurable app publishing with build/check commands, versioned artifacts and release notes from the latest changelog entry.
- Commit and push app changes and the release tag; upload and verify GitHub release assets before publishing the stable release.
- Generate and style-check the Homebrew cask and installation table, then commit and push only the app's tap files.
- Add saved release state for retries, shared publish/cleanup locks, dry-run commands and guarded cleanup of generated output.
- Document app setup, publishing, Homebrew updates, recovery and local tooling tests.
- Add agent instructions for creating reproducible screenshot scripts and product images.
