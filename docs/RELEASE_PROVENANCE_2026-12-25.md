# Release artifact provenance (audit F20)

Date: 2026-12-25
Branch: `fix/audit-nbug-updates`
Scope: how Windows, Android and web release builds are bound to an exact source commit, artifact checksums, route inventory, tool capability matrix and signing state.

## Status of F20

No signed Windows, Android or web artifact was built from the audit head in this cloud workspace, and no physical device inspection was done. Existing `0.0.605` artifacts predate both audit passes. F20 stays blocked until CI builds the three platforms from the exact accepted commit and a person installs and checks those artifacts. The machinery below makes those builds verifiable and fails closed when a manifest, commit or artifact does not match.

The machine-readable proof for a build is `provenance-manifest.json`, generated next to `release-manifest.json` in each release workflow and verified with the exact `$GITHUB_SHA` before upload or publish. The release manifest records channel, changelog, checks and device results; the provenance manifest records the exact artifact bytes and hashes.

## Manifest schema (`atlas.provenance.v1`)

| Field | Meaning |
| --- | --- |
| `schema` | Fixed string `atlas.provenance.v1`. |
| `platform` | `android`, `web` or `windows`. |
| `channel` | `developer`, `preview` or `stable`, matching the release gate. |
| `version`, `build` | `package.json` version and CI run number (or local build label). |
| `commit` | Exact 40-character lowercase source commit SHA. Short SHAs are rejected. |
| `branch`, `workflow`, `runId`, `runUrl`, `builtAt` | CI identity and ISO date-time with timezone. |
| `artifactScope` | `files` (basenames, for APK/EXE/ZIP files) or `directory` (relative tree, for `web/dist`). |
| `artifacts` | Sorted list of `{ name, bytes, sha256 }` computed from the real built files. |
| `signed`, `signing` | `signed` is `false` unless a real signing provenance record is supplied. Android records the APK signature scheme, verifier (`apksigner verify --print-certs`), verified time and certificate SHA-256 after the certificate check passes. Windows and web builds are unsigned in this repository, so their manifests say `signed: false`. A claim of `signed: true` without provenance fails validation. |
| `checks` | `typecheck`, `lint`, `unitTests`, `integrationTests`, `deviceTests`, each `pass`, `fail` or `not-run`. Missing checks stay `not-run`; the tooling never invents a pass. |
| `capabilityMatrix` | Derived at build time from `src/platform/capabilities.ts`, `screenManifest.ts` and `toolAvailability.ts` (read with the TypeScript compiler, no build step): every declared route, the per-operation state on Android/web/Windows, and every platform-dependent tool with its availability. It cannot drift from the checked-in registry. |
| `blockers` | Plain list of known limits for this build, if any. |

## Commands

Generate a manifest from real artifacts:

```bash
node scripts/release/provenance-manifest.cjs \
  --platform android --channel developer --build 42 \
  --commit "$GITHUB_SHA" --branch "$GITHUB_REF_NAME" \
  --workflow "Build Atlantis APK" --run-id "$GITHUB_RUN_ID" \
  --run-url "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" \
  --artifact-file out/Atlantis-42.apk --signing signing-provenance.json \
  --out provenance-manifest.json

node scripts/release/provenance-manifest.cjs --platform web \
  --commit "$GITHUB_SHA" --branch "$GITHUB_REF_NAME" --workflow "Build Atlas web (PWA)" \
  --artifact-dir web/dist --out provenance-manifest.json
```

Verify before upload or publish:

```bash
node scripts/release/provenance-manifest.cjs --verify provenance-manifest.json \
  --artifacts-dir out --expect-commit "$GITHUB_SHA"
node scripts/release/provenance-manifest.cjs --verify provenance-manifest.json \
  --artifacts-dir web/dist --expect-commit "$GITHUB_SHA" --require-all
```

Verification fails on a malformed manifest, wrong schema, bad or short commit, mismatched expected commit, missing artifact, changed byte size, changed SHA-256, unsafe artifact path, invalid check/operation value, or a signing claim without provenance. The CLI never defaults `signed` to true: `--signed true` requires `--signing <file>` with scheme, verifier, ISO `verifiedAt` and certificate SHA-256 or signing id.

## CI wiring

- **Web** (`.github/workflows/atlas-web.yml`): after the build and browser checks, hashes the whole `web/dist` tree, verifies it against `$GITHUB_SHA`, uploads `provenance-manifest.json` with the release manifest artifact, and re-verifies it in the publish job against the downloaded `site` directory before GitHub Pages deployment. Web builds are unsigned, so `signed: false`.
- **Windows** (`.github/workflows/atlas-windows.yml`): after the installer, portable exe and zip are built, hashes `desktop/dist/*.exe`, `*.zip`, `latest.yml` and `*.blockmap`, verifies them, uploads the manifest with the release manifest artifact, and attaches it to a published release. Windows builds disable signing discovery in CI, so `signed: false`.
- **Android** (`.github/workflows/atlas-apk.yml`): after the release APK is renamed, writes signing provenance only from the already-verified release keystore certificate (`android/app/signing-cert.sha256`, checked by `apksigner` and matched to the key), hashes the renamed APK, verifies it against `$GITHUB_SHA`, uploads `atlas-provenance-android`, and attaches the manifest to a published release. The official publish workflow requires the provenance steps to pass and verifies the downloaded APK against the manifest and `RELEASE_COMMIT` before publishing.
- Existing release gate and channel checks are unchanged and still decide whether a stable or preview release may publish.

## What this proves and what it does not

Provenance proves that a named CI run produced specific bytes from a specific commit with the recorded signing state and capability matrix, and that the bytes did not change before publishing. It does not prove the build is reproducible from source, does not replace the dependency/security gate (`docs/NPM_AUDIT_TRIAGE.md`, `docs/security/`), and does not prove the artifact works on a device. Real Windows, Android and web device checks and their receipts remain separate open blockers for F03, F10, F20, F21 and F28.
