# Publishing an app

This template provides a local publishing command for a macOS app: build and check the app, commit and push its source, publish a GitHub release using the latest changelog entry, update the Homebrew cask and install table, then remove generated output.

The template contains a minimal Tauri 2 desktop window and an `npm run build` command using `tauri build`. Configure the real app's identity, packaging and `publish.config.json`, then maintain its version and changelog for subsequent releases. The publisher delegates packaging to that build command; signing, notarization and a distributable for the intended platform still need app-specific configuration.

## Set up the next app

1. Use the Node.js 26 version pinned in `.node-version` and install the app's build dependencies and [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Install Git, GitHub CLI (`gh`) and Homebrew (`brew`) on the publishing Mac.
2. Run [bootstrap](DEVELOPMENT.md) in a fresh copy. Review the generated repository, cask, bundle name and application description in `publish.config.json`.
3. Adapt the existing `npm run build` to produce the real app's distributable, or change `build.command`. Extend `build.checks` with the app's real tests and validation. The default `npm test` includes publishing/cleanup and starter-stack Node tests, then Rust tests. Use `npm run check` for the full check including Playwright after installing its browsers.
4. Have an existing GitHub app repository and a separate local Homebrew tap checkout. Both must be on their configured branches, normally `main`, with `origin` fetch and push URLs pointing to the configured GitHub repositories. The tap needs an existing remote branch. The app must not be behind or diverged; finish any merge/rebase first. Configure a Git identity and permission to commit and push directly to both branches and create releases.
5. Authenticate GitHub CLI and Git, then preview the release before publishing:

```sh
gh auth login --hostname github.com
gh auth status
npm run publish:dry-run
```

The default tap location is `../homebrew-tap` and its repository is `oliverjessner/homebrew-tap`. Point it at another checkout through configuration or an environment override:

```sh
HOMEBREW_TAP_DIR=/absolute/path/to/homebrew-tap npm run publish:dry-run
```

Keep `Casks/<cask>.rb` and `README.md` in the tap free of pending edits before publishing. Other staged or unstaged tap files can remain; the publisher commits only those two target files. Unrelated unpushed tap commits are rejected. A clean tap that is behind its remote is fast-forwarded during publishing.

## Configure names, URLs and output

All release settings live in [`publish.config.json`](../publish.config.json).

| Setting                                                        | Fill in                                                                                                                                      |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.name`, `app.description`, `app.homepage`                  | Display name, short Homebrew description, HTTPS homepage.                                                                                    |
| `github.repository`, `github.branch`, `github.tagPrefix`       | `owner/repo`, publishing branch, and usually `v`.                                                                                            |
| `build.checks`                                                 | Non-empty array of check command arrays, executed in order.                                                                                  |
| `build.command`                                                | Command array producing the final app archive, such as `["npm", "run", "build"]`.                                                            |
| `artifacts`                                                    | Paths relative to the app checkout containing `{version}`. Only filename `*` wildcards are supported. Keep the output paths your build uses. |
| `homebrew.repository`, `homebrew.directory`, `homebrew.branch` | Tap repository, separate checkout path, and publishing branch.                                                                               |
| `homebrew.cask`, `homebrew.app`                                | Lowercase cask token such as `my-app`, and the archive's bundle name such as `MyApp.app`.                                                    |
| `homebrew.artifact`                                            | Filename pattern containing `{version}` that selects exactly one uploaded app archive.                                                       |
| `homebrew.arch`                                                | `arm64` by default; `intel` or `null` for another appropriate artifact.                                                                      |
| `homebrew.minimumMacos`                                        | Optional Homebrew macOS symbol such as `ventura`, without `:`; `null` leaves it unspecified.                                                 |
| `homebrew.binary`, `homebrew.zap`                              | Optional bundled CLI link and explicit app-owned paths for Homebrew's zap operation.                                                         |
| `cleanup.afterPublish`, `cleanup.paths`                        | Whether successful publishing removes output, and which permitted generated directories it removes.                                          |

Commands are executable/argument arrays, not shell strings. Put multi-step packaging in the app's build script. That script must also keep any Tauri/Cargo or other platform version metadata aligned with `package.json`.

The default artifact patterns cover `dist/` and Tauri's release DMG directory. Matching files must be non-empty, refreshed by this build, ignored by Git and untracked. Filenames must start with a letter or digit and use only letters, digits, dots, underscores or hyphens. The same filename in two output directories is ambiguous. Homebrew accepts one selected `.dmg`, `.zip`, `.tgz` or `.tar.gz` containing the configured `.app` bundle.

For an optional bundled CLI, include the app bundle name in `source`. The publisher adds Homebrew's `#{appdir}/` prefix:

```json
"binary": {
  "source": "MyApp.app/Contents/MacOS/my-app",
  "target": "my-app"
}
```

Leave `binary` as `null` if there is no CLI. Leave `zap` as `[]`, or add explicit paths below `~/Library/` owned by this app, such as `~/Library/Application Support/com.example.myapp`. Traversal and wildcard paths are rejected. The generated cask follows the [Homebrew Cask Cookbook](https://docs.brew.sh/Cask-Cookbook).

## Prepare each version

Set a stable `x.y.z` version in `package.json`, run `npm run sync:version` and place that version first in `docs/changelog.md`, with a non-empty entry:

```markdown
# 1.2.3

- Add the new feature.
- Fix the reported problem.

# 1.2.2

- Previous release changes.
```

`## [1.2.3] - YYYY-MM-DD` headings are also supported. The publisher uses the newest version's body, including its subsections, as the release notes. An empty entry, version mismatch or leading `Unreleased` entry stops publication. It does not increment versions automatically.

## Preview and publish

```sh
npm run publish:dry-run
npm run publish
```

The preview reads local configuration, branches, pending changes, changelog and cleanup paths. It requires configured app build/check scripts and the local tap checkout. It does not build, fetch remote changes, commit, push or upload; it cannot establish that the build or remote permissions will succeed.

Full publishing runs the configured checks and build, validates the artifacts and cask style, then commits **all non-ignored app changes**, including deletions and untracked files. Review the preview and working tree first. It pushes the configured app branch and an annotated version tag, and verifies the remote commit identities.

The publisher creates a draft GitHub release, uploads and checks every artifact's SHA-256 and size, then publishes it as the latest stable release. It uses the explicit source commit and verified tag; see the [GitHub CLI release-create documentation](https://cli.github.com/manual/gh_release_create).

Next it generates `Casks/<cask>.rb` with the exact asset URL and checksum, updates the tap README's installation row, checks Homebrew style, and commits/pushes those files. Cleanup runs only after the public assets and tap push have been verified. A completed run removes its saved state.

Keep the generated output for a release with:

```sh
npm run publish -- --skip-cleanup
```

## Resume or update Homebrew

Failures after preparation retain `.publish-state.json` and the remaining artifacts. Resume the saved release without rebuilding:

```sh
npm run publish:resume
```

Resume requires the same clean source commit, version, changelog and publish configuration. Before an unfinished upload resumes, saved local artifacts must still match their checksums. Existing tags and public assets are checked and never overwritten. Conflicting state stops the run and preserves what remains. Cleanup-only retries recheck the public assets, tag and saved tap commit.

If a failed tap commit leaves the publisher's exact generated cask and README, resume retries those saved changes. Manual edits to those files stop the retry for review. An unpushed matching publisher commit can also be retried. Do not remove the saved state merely to bypass a failure.

To create or repair the Homebrew entry for an already public stable release matching `package.json`:

```sh
npm run publish:brew
```

This verifies the selected remote asset, then commits and pushes the tap update. It does not build the app, commit its source, create a release or clean local output. An unfinished saved publish must be resumed first.

## Clean generated output separately

```sh
npm run clean
npm run clean -- --dry-run
npm run clean -- --apply
```

The first two commands preview. `--apply` intentionally deletes every configured generated directory, including current or unpublished local app artifacts. It does not require an existing GitHub release. An unfinished `.publish-state.json` blocks standalone deletion.

Only `dist`, `build`, `coverage`, `.release-tmp`, `src-tauri/target`, or directories below those roots can be selected. All targets are checked before deletion. Tracked files, nested Git repositories, symlink targets/ancestors and external or dangling descendant symlinks block cleanup. Contained framework symlinks are unlinked without traversal. Source files, `node_modules` and user data directories are outside the default list; keep personal data outside configured generated output.

Publishing and cleanup share a `.publish.lock`; publishing also locks the tap checkout. Normal exits release the locks. If a process was killed, inspect the lock's recorded PID and confirm no publish/cleanup is still running before manually removing that checkout's stale lock. Use the actual tap path if overridden:

```sh
cat .publish.lock
cat ../homebrew-tap/.publish.lock
```

After confirming both processes are stopped, remove only the stale lock files that exist. Preserve `.publish-state.json` for resume.

## Check the tooling

```sh
npm test
```

The tests use local fixtures and mocked publishing commands. They do not publish a real release or update the live Homebrew tap. Run the app's own build and acceptance checks as well.

The workflow follows the existing [NO-BULLSHIT-RSS](https://github.com/oliverjessner/NO-BULLSHIT-RSS/blob/main/publish.sh), [PineFetch](https://github.com/oliverjessner/PineFetch/blob/main/scripts/publish.sh) and [BulkPixel](https://github.com/oliverjessner/BulkPixel/blob/main/scripts/publish.sh) publishers, with project-specific names and output settings moved into configuration.
