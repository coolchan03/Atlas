# npm audit triage and security evidence (25 December 2026)

This file records the dependency advisories reported by `npm audit` for the current lockfile and the release gate that
tracks them. It is a triage and evidence record, not a claim that the app is free of vulnerabilities and not a legal
clearance. No `npm audit fix --force` was applied. Major and native upgrades were selected only after peer-range checks
and focused tests; see "Dependency updates applied in this pass" below.

## 0.611 (31 December 2026): no high or critical advisories left

The older sections below are kept as the record of earlier builds. Their five exceptions are gone.

| Package set | What changed | Left open |
| --- | --- | --- |
| Root (`package-lock.json`, SHA-256 `f7f0b5d5fe9dafea5a9d134990ea02d51dd473af1540a7074e747dcd4f2cbc94`) | Removed the unused `eslint-plugin-react-compiler` (the lint config never loaded it), which took `zod` 3 and `zod-validation-error` 3 with it. Overrode `react-native-svg`'s `css-select` to `^7.0.0` (`domutils` 4); the app does not import `react-native-svg/css`, the only code that loads it. `js-yaml` and `ws` moved to patched releases. | 1 moderate (`minimatch`) |
| `web/` | Overrides for `tar`, `sharp` and `serialize-javascript`. `sharp` and `tar` are Node-only helpers under `@huggingface/transformers`; `serialize-javascript` runs only while the service worker is built. | 1 moderate (`ua-parser-js`) |
| `desktop/` | Electron 39 to 45, which also drops `extract-zip`. `tar` overridden to 8 under `electron-builder`. `js-yaml` and `cross-spawn` patched. | 8 moderate, most in the installer tools; `electron-updater` and `semver` ship in the app |

Electron 40 to 45 breaking changes were checked against the shell: the preload loads only `electron`, the main process
does not use Electron's clipboard module, `display-capture` was already an allowed permission, and only x64 is built.
`safeStorage`'s synchronous calls are deprecated in 45 and need replacing before Electron 46.

## Re-verified for 0.0.606 (26 December 2026)

- `package-lock.json` changed with the 0.0.606 version bump. New SHA-256:
  `a25c5cc191114426dfe3b4c784acd964b1038dc2f3720b7483ae8b88faf53522`.
- Fresh `npm audit --json` and `npm audit --json --omit=dev` reports were saved again to
  `docs/security/npm-audit-all.json` and `docs/security/npm-audit-production.json`: 8 advisories all (3 moderate,
  5 high, 0 critical) and 5 production (3 moderate, 2 high, 0 critical); the same 5 documented exceptions apply.
- `npm run security:gate` exit 0 (0 unexplained high/critical); `npm run security:sbom` regenerated
  `docs/security/sbom.cdx.json` (1,194 components, new lockfile SHA-256 recorded in `metadata.properties`);
  `npm run security:licenses` regenerated `docs/security/license-inventory.txt` with the same 2 findings.

## Fresh audit (25 December 2026, after the dependency updates)

- Commands: `npm audit --json` and `npm audit --json --omit=dev`, run with npm 11.19.1 on Node 24.22.1 against the
  updated `package-lock.json` (SHA-256 `892fe392d1af11c2692d512fa51ac54d87324691841f19cd100c126214d2227e`).
- All dependencies: **8 advisories** (3 moderate, 5 high, 0 critical).
- Production dependencies (`--omit=dev`): **5 advisories** (3 moderate, 2 high, 0 critical).
- Full JSON reports are committed at `docs/security/npm-audit-all.json` and
  `docs/security/npm-audit-production.json`.
- The audit at the start of this pass had 21 advisories (16 moderate, 5 high) all and 9 (7 moderate, 2 high)
  production. The updates below cleared 13 moderate advisories; the 5 high advisories remain covered by the same
  time-limited exceptions.

## Production advisories (shipped dependency graph)

| Package | Severity | Direct | Path | Fix offered by npm | Decision (25 Dec 2026) |
| --- | --- | --- | --- | --- | --- |
| `css-select` | high | no | `react-native-svg@15.16.2` -> `css-select@5.2.2` | none (`fixAvailable: false`) | Documented exception `prod-css-select-high` until 2027-03-31. `node-html-parser@9.0.23` now uses `css-select@7.0.0`; the remaining path is `react-native-svg`. Replacement or a tested override needs an Android/Windows/web native build regression test. |
| `domutils` | high | no | `react-native-svg` -> `css-select@5.2.2` -> `domutils@3.2.2` | none (`fixAvailable: false`) | Documented exception `prod-domutils-high` until 2027-03-31. Advisories: GHSA-42h4-gpjh-8xhf (high, `removeSubsets()` CPU), GHSA-67qx-9g9r-35qr (high, `getFeed()` nested media) and four moderate deep-nesting/quadratic-time advisories. The app does not accept user-supplied CSS selectors. |
| `css-what` | moderate | no | `react-native-svg` -> `css-select` -> `css-what@6.2.2` | none | Tracked with `css-select`. Advisories: GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff. |
| `react-native-svg` | moderate | yes | direct dependency (pulls `css-select`/`css-what`) | none | `15.16.2` is the latest release and still pulls `css-select@5.2.2`; needs a native Android/Windows build regression test before any replacement or override. |
| `react-native-spotlight-tour` | moderate | yes | direct dependency (`react-native-svg`) | none | Tracked with `react-native-svg`. |

Mitigation for untrusted HTML in our own readers: `read_url` and external history import go through
`src/utils/boundedHtml.ts` first (2M characters, depth 64, 30k elements, 16k tag characters), scripts/styles/comments
are stripped, and response reads stop at a hard ceiling. That covers the HTML parser path with `node-html-parser@9.0.23`;
the remaining `css-select`/`domutils`/`css-what` advisories are under `react-native-svg`. Tests:
`__tests__/unit/services/tools/boundedHtml.test.ts` and `readUrlHtmlLimits.test.ts` pass with the upgraded parser.
This is mitigation, not elimination.

## Development-only advisories (not shipped in the Android, Windows or web app)

| Package | Severity | Path | Fix offered by npm | Decision |
| --- | --- | --- | --- | --- |
| `eslint-plugin-react-compiler` | high | direct dev dependency (pulls `zod`, `zod-validation-error`) | major downgrade to `0.0.0` | Documented exception `dev-eslint-plugin-react-compiler-high`. The latest release `19.1.0-rc.2` still depends on `zod ^3.22.4`; the offered "fix" removes the plugin. Dev-only. |
| `zod` | high | `eslint-plugin-react-compiler` -> `zod` | via plugin downgrade | Documented exception `dev-zod-high` (GHSA-mrhx-c7xc-m3w5, memory exhaustion). Dev-only. |
| `zod-validation-error` | high | `eslint-plugin-react-compiler` -> `zod-validation-error` | via plugin downgrade | Documented exception `dev-zod-validation-error-high`. Dev-only. |

## Dependency updates applied in this pass

| Package | Change | Effect | Checks and limits |
| --- | --- | --- | --- |
| `node-html-parser` | `7.1.0` -> `9.0.23` (major; keeps a CommonJS entry `dist/index.cjs`) | Cleared the `node-html-parser` moderate and its `css-select@5`/`domutils@3` path; brings `css-select@7.0.0`, `domutils@4.1.2`, `css-what@8.1.0`. | `boundedHtml.test.ts` + `readUrlHtmlLimits.test.ts` (13 tests), `externalHistory.test.ts` and `historyImport.rendered.test.tsx` pass. Android/Windows/web builds were not run here. |
| `react-native-reanimated` / `react-native-worklets` | `4.2.1` -> `4.2.3` and `0.7.3` -> `0.8.3`, both pinned exact | Cleared both moderates and their `semver` path. `4.2.3` peers are React Native `0.80 - 0.84` and worklets `0.7 - 0.8`; `0.8.3` peers are React Native `0.81 - 0.85`, matching the repo's React Native `0.83.1`. Reanimated `4.9.0` requires React Native `0.87 - 0.89`, so it was not chosen. | `npm ls --depth=0` is clean; Jest `AnimatedPressable.test.tsx` (11 tests) passes. Native builds and on-device animation checks were not run here. |
| `dependency-cruiser` | `18.0.0` -> `18.9.1` (dev) | Cleared the `dependency-cruiser` moderate (`semver`). Requires Node `^22 || ^24 || >=26`; CI workflows use Node 22 or 24. | `npm run depcruise` exit 0: 2,878 modules, 14,875 dependencies, no violations (122 stale known violations in the baseline only). |
| Jest/`@jest/globals` chain and `semver` | non-force `npm audit fix` updated lockfile entries within allowed ranges (Dev) | Cleared 9 moderate advisories: `@jest/globals` moved `30.5.2` -> `30.4.1` (30.5.x is in the flagged range), with the `glob`/`minimatch`/`test-exclude`/`babel-plugin-istanbul`/`jest-snapshot`/`@jest/expect`/`@jest/transform` chain and `semver` refreshed where ranges allow. | Focused Jest suites pass after the update. `npm audit fix` exits 1 while unfixed advisories remain; full Jest was not run here (CI runs it). |

Not applied: `react-native-svg`/`react-native-spotlight-tour` replacement (no fixed release offered; needs native build
regression tests), an override of `react-native-svg`'s `css-select` (would mix selector major versions without a native
test), and the `eslint-plugin-react-compiler` downgrade (removes the plugin and does not fix the dependency need).

## Security gate, SBOM and license inventory

- `docs/security/security-exceptions.json`: narrow, time-limited exceptions for the 5 high advisories above (2
  production, 3 development). Each entry needs package(s), exact severity, environment, rationale, owner and expiry.
- `scripts/security/security-gate.cjs`: reads a fresh all-dependencies audit and a fresh production audit. High and
  critical advisories fail unless an exception matches the package, exact severity and environment and is unexpired.
  Moderate and low advisories are reported but do not block. Expired exceptions fail; stale exceptions warn. Missing
  or damaged reports fail closed. An omitted `--prod` report treats every advisory as production (stricter).
  Command: `npm run security:gate` (or CI's fresh `/tmp` reports).
- `scripts/security/sbom.cjs`: builds a deterministic CycloneDX 1.6 JSON SBOM from `package-lock.json` (root
  application, 1,194 components, purls, integrity hashes when present, licenses when present, resolved dependency
  graph). Committed baseline: `docs/security/sbom.cdx.json` (lockfile SHA-256
  `a25c5cc191114426dfe3b4c784acd964b1038dc2f3720b7483ae8b88faf53522` after the 0.0.606 lockfile update).
  `npm run security:sbom` regenerates it.
  Two license fields are absent from the lockfile: the root project (private, no license declared in package.json) and
  `exit@0.1.2` (dev transitive); the dependency inventory counts the latter.
- `scripts/security/license-inventory.cjs`: reports dependency license counts, missing license fields, copyleft
  packages and the skill-pack audit below. Committed report: `docs/security/license-inventory.txt`.
  `npm run security:licenses` regenerates it; `--strict` exits 1 on any finding.
- CI: `.github/workflows/atlas-core-audit.yml` runs fresh production and all-dependency audits, the security gate, SBOM
  generation and the license inventory on every run, and uploads all reports as the `atlas-security-reports` artifact
  (30 days). A new unexplained high/critical advisory fails the Core Audit job.

Local command results on 25 December 2026 (working tree, not committed):

- `npm run security:gate` on the fresh reports: exit 0 — 0 critical, 5 high, 3 moderate across all dependencies; 5
  documented exceptions, 0 unexplained.
- `node scripts/security/sbom.cjs --out docs/security/sbom.cdx.json`: exit 0, 1,194 components.
- `node scripts/security/license-inventory.cjs --out docs/security/license-inventory.txt`: exit 0 (report only), 1,194
  packages, 2 findings: 1 missing package license field (`exit@0.1.2`) and 1 copyleft dev package
  (`eslint-plugin-sonarjs@1.0.4`); 0 skill packs with no upstream license.
- Gate behavior is not zero risk: it requires every high/critical advisory to be fixed or explicitly accepted with a
  dated exception. Moderate advisories do not block.

## Skill-pack license and script-execution audit

- 15 bundled pack JSON files; 14 attribution rows in `src/skills/packs/ATTRIBUTION.md` for 15 packs (`easel-shared.json`
  shares the Easel license). Expected attribution is recorded in `scripts/security/skill-pack-licenses.cjs`.
- Removed two packs with no upstream license: `taxfiler.json` (`chaturchatur/tax-filer`) and `leadresearch.json`
  (`actrun-ai/awesome-agent-skills`, one skill). They were removed from `src/skills/packs/`, the loader/exports,
  categories, attribution, build/security manifests and tests. The inventory now reports 0 packs with no upstream
  license.
- 15 of 15 remaining pack files have a verified LICENSE file (14 distinct license files). Licenses: MIT (12 packs),
  Apache-2.0 (`easel.json`, `easel-shared.json`), AGPL-3.0 (`sellbird.json`).
- **AGPL-3.0:** `sellbird.json` is bundled as text guidance; Atlantis uses its own outreach tools and does not run
  Sellbird's server. Distribution obligations for AGPL content still deserve legal review before a stable release.
- **Embedded scripts are data only:** 354 script files (`scripts/*.py`, `*.sh`, `*.js`, etc.) are kept as text across 7
  packs (`easel.json`, `easel-shared.json`, `socialcrawl.json`, `benai.json`, `cpa.json`, `bookkeeping.json`,
  `financeskills.json`). Static audit of `src/skills/packs.ts`: no `child_process`, `execSync`, `execFile`, `spawn(`,
  `eval(` or `new Function` calls. `src/skills/skillCapabilities.ts` reports skills that need scripts as unavailable with
  the adapter text "Skill script (not run)" and states "Atlantis does not install or run skill scripts". A model can still
  follow a skill's text and ask to run a tool; tools remain behind their own permission gates. The inventory re-checks
  these markers on every CI run.
- One dev-only package carries a copyleft license (`eslint-plugin-sonarjs@1.0.4`, LGPL-3.0-only) and is flagged for
  review; it is not part of the shipped production graph.

## Remediation plan

1. Run Android, Windows and web builds on a commit that includes the dependency updates, and check app startup, animation
   and page reading on real devices (reanimated `4.2.3`, worklets `0.8.3`, `node-html-parser@9.0.23`).
2. Replace `react-native-svg` (or apply a tested dependency override) after those native builds to clear the remaining
   `css-select`/`domutils`/`css-what` advisories; `react-native-spotlight-tour` follows `react-native-svg`.
3. Replace `eslint-plugin-react-compiler` when it ships with a fixed `zod` range; the offered `0.0.0` downgrade is not
   useful. Dev-only.
4. Re-run both audit commands after any dependency update. Exceptions expire 2027-03-31; renew only with a fresh review.
5. Record signed release checksums when the release pipeline produces a candidate from the accepted HEAD.

## Residual risk and evidence limits

- This pass ran on a Linux workspace; it did not build signed Windows, Android or web artifacts and has no signed
  release checksums. Reproducible build provenance and signed package verification remain release-pipeline and
  device-evidence work outside this document.
- Native dependency updates were checked with peer ranges, `npm ls`, dependency-cruiser and focused Jest suites, but no
  native compile or device animation run happened here.
- The security gate enforces documented exceptions on the Core Audit workflow; it is not a signed security acceptance,
  not a penetration test, and not proof that the remaining moderate/native advisories are unreachable.
- CI for this working tree had not been observed when this file was written.
