# 0.0.1

- Add configurable app publishing with build/check commands, versioned artifacts and release notes from the latest changelog entry.
- Commit and push app changes and the release tag; upload and verify GitHub release assets before publishing the stable release.
- Generate and style-check the Homebrew cask and installation table, then commit and push only the app's tap files.
- Add saved release state for retries, shared publish/cleanup locks, dry-run commands and guarded cleanup of generated output.
- Document app setup, publishing, Homebrew updates, recovery and local tooling tests.
- Add agent instructions for creating reproducible screenshot scripts and product images.
