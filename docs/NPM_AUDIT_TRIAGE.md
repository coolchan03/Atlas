# npm audit triage and security evidence (25 December 2026)

This file records the dependency advisories reported by `npm audit` for the current lockfile and the release gate that
tracks them. It is a triage and evidence record, not a claim that the app is free of vulnerabilities and not a legal
clearance. No `npm audit fix --force` or untested major upgrade was applied.

## Fresh audit (25 December 2026)

- Commands: `npm audit --json` and `npm audit --json --omit=dev`, run with npm 11.19.1 on Node 24.22.1 against the
  current `package-lock.json` (unchanged by this pass).
- All dependencies: **21 advisories** (16 moderate, 5 high, 0 critical).
- Production dependencies (`--omit=dev`): **9 advisories** (7 moderate, 2 high, 0 critical).
- Full JSON reports are committed at `docs/security/npm-audit-all.json` and
  `docs/security/npm-audit-production.json`.
- Counts match the 23-24 December triage; no advisory was removed or added by this source pass because the lockfile
  did not change.

## Production advisories (shipped dependency graph)

| Package | Severity | Direct | Path | Fix offered by npm | Decision (25 Dec 2026) |
| --- | --- | --- | --- | --- | --- |
| `css-select` | high | no | `node-html-parser` -> `css-select`; `react-native-svg` -> `css-select` | none (`fixAvailable: false`) | Documented exception `prod-css-select-high` until 2027-03-31. No fixed release for this lockfile; a major bump also changes `react-native-svg` and needs a native build regression test. |
| `domutils` | high | no | `css-select` -> `domutils` | none (`fixAvailable: false`) | Documented exception `prod-domutils-high` until 2027-03-31. Advisories: GHSA-42h4-gpjh-8xhf (high, `removeSubsets()` CPU), GHSA-67qx-9g9r-35qr (high, `getFeed()` nested media) and four moderate deep-nesting/quadratic-time advisories. Mitigated by bounded HTML input before parsing. |
| `node-html-parser` | moderate | yes | direct dependency (pulls `css-select`) | major upgrade to `9.0.23` | Not applied in this pass. Bounded input and element limits reduce hostile-input exposure; a tested upgrade with page-reading regression tests is open. |
| `react-native-svg` | moderate | yes | direct dependency (pulls `css-select`/`css-what`) | none | Needs native Android/Windows build regression test before any replacement. |
| `react-native-reanimated` | moderate | yes | direct dependency (pulls `semver`) | available (`npm audit fix`) | Not applied in this pass; needs native build and animation regression tests. |
| `react-native-spotlight-tour` | moderate | yes | direct dependency (`react-native-svg`) | none | Tracked. |
| `react-native-worklets` | moderate | yes | direct dependency (pulls `semver`) | major upgrade to `0.15.0` | Needs reanimated/worklets native compatibility check. |
| `css-what` | moderate | no | `css-select` -> `css-what` | none | Tracked with `css-select`. Advisories: GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff. |
| `semver` | moderate | no | `react-native-worklets` / `react-native-reanimated` (and other tools) | via `react-native-worklets` major upgrade | GHSA-rfgr-cjwv-66j6 (ReDoS in range parsing). Tracked. |

Mitigation shared by the two high production advisories: untrusted HTML for `read_url` and external history import goes
through `src/utils/boundedHtml.ts` first (2M characters, depth 64, 30k elements, 16k tag characters), scripts/styles/comments
are stripped, and response reads stop at a hard ceiling. The app does not accept user-supplied CSS selectors. Tests:
`__tests__/unit/services/tools/boundedHtml.test.ts` and `readUrlHtmlLimits.test.ts`. This is mitigation, not elimination.

## Development-only advisories (not shipped in the Android, Windows or web app)

| Package | Severity | Path | Fix offered by npm | Decision |
| --- | --- | --- | --- | --- |
| `eslint-plugin-react-compiler` | high | direct dev dependency (pulls `zod`, `zod-validation-error`) | major downgrade to `0.0.0` | Documented exception `dev-eslint-plugin-react-compiler-high`. The offered "fix" removes the plugin; dev-only. |
| `zod` | high | `eslint-plugin-react-compiler` -> `zod` | via plugin downgrade | Documented exception `dev-zod-high` (GHSA-mrhx-c7xc-m3w5, memory exhaustion). Dev-only. |
| `zod-validation-error` | high | `eslint-plugin-react-compiler` -> `zod-validation-error` | via plugin downgrade | Documented exception `dev-zod-validation-error-high`. Dev-only. |
| `@jest/globals` | moderate | direct dev dependency (`@jest/expect`) | available | Left for a separate tested test-tooling update. |
| `@jest/expect`, `@jest/transform`, `babel-plugin-istanbul`, `glob`, `jest-snapshot`, `minimatch`, `test-exclude` | moderate | test runner chain (`glob` GHSA-3g3m-2fjr-6pw4; `minimatch` GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4) | available | Dev/test only; left for a separate tested tooling update. |
| `dependency-cruiser` | moderate | direct dev dependency (`semver`) | available | Dev-only; left for a separate tested update. |

## Security gate, SBOM and license inventory

- `docs/security/security-exceptions.json`: narrow, time-limited exceptions for the 5 high advisories above (2
  production, 3 development). Each entry needs package(s), exact severity, environment, rationale, owner and expiry.
- `scripts/security/security-gate.cjs`: reads a fresh all-dependencies audit and a fresh production audit. High and
  critical advisories fail unless an exception matches the package, exact severity and environment and is unexpired.
  Moderate and low advisories are reported but do not block. Expired exceptions fail; stale exceptions warn. Missing
  or damaged reports fail closed. An omitted `--prod` report treats every advisory as production (stricter).
  Command: `npm run security:gate` (or CI's fresh `/tmp` reports).
- `scripts/security/sbom.cjs`: builds a deterministic CycloneDX 1.6 JSON SBOM from `package-lock.json` (root
  application, 1,232 components, purls, integrity hashes when present, licenses when present, resolved dependency
  graph). Committed baseline: `docs/security/sbom.cdx.json` (lockfile SHA-256
  `166433c110e456e0e568f51e098909f4de75966d4fc1cbdc0614f3571c0ff4d7`). `npm run security:sbom` regenerates it.
  Two license fields are absent from the lockfile: the root project (private, no license declared in package.json) and
  `exit@0.1.2` (dev transitive).
- `scripts/security/license-inventory.cjs`: reports dependency license counts, missing license fields, copyleft
  packages and the skill-pack audit below. Committed report: `docs/security/license-inventory.txt`.
  `npm run security:licenses` regenerates it; `--strict` exits 1 on any finding.
- CI: `.github/workflows/atlas-core-audit.yml` runs fresh production and all-dependency audits, the security gate, SBOM
  generation and the license inventory on every run, and uploads all reports as the `atlas-security-reports` artifact
  (30 days). A new unexplained high/critical advisory fails the Core Audit job.

Local command results on 25 December 2026 (working tree, before commit):

- `npm run security:gate` on the fresh reports: exit 0 — 0 critical, 5 high, 16 moderate; 5 documented exceptions,
  0 unexplained.
- `node scripts/security/sbom.cjs --out docs/security/sbom.cdx.json`: exit 0, 1,232 components.
- `node scripts/security/license-inventory.cjs --out docs/security/license-inventory.txt`: exit 0 (report only).
- Gate behavior is not zero risk: it requires every high/critical advisory to be fixed or explicitly accepted with a
  dated exception. Moderate advisories do not block.

## Skill-pack license and script-execution audit

- 17 bundled pack JSON files (16 attribution rows in `src/skills/packs/ATTRIBUTION.md`; `easel-shared.json` shares the
  Easel license). Expected attribution is recorded in `scripts/security/skill-pack-licenses.cjs`.
- 15 pack files have a verified LICENSE file (14 distinct license files). Licenses: MIT (12 packs), Apache-2.0
  (`easel.json`, `easel-shared.json`), AGPL-3.0 (`sellbird.json`).
- **2 packs have no upstream license file:** `taxfiler.json` (`chaturchatur/tax-filer`) and `leadresearch.json`
  (`actrun-ai/awesome-agent-skills`, one skill). Only one skill was copied from each. This stays an open legal decision:
  get permission/a license or remove them before a stable release. The inventory flags them; it does not invent a license.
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

## Remediation plan (not applied in this pass)

1. `node-html-parser` 9.0.23 is offered as a major upgrade. Try it in a separate lockfile update with page-reading and
   bounded-HTML regression tests; if it removes the `css-select`/`domutils` high advisories, update the exceptions and
   run Android/Windows/web builds before merging.
2. Test native upgrades of `react-native-svg`, `react-native-reanimated`, `react-native-worklets` and
   `react-native-spotlight-tour` in the Android and Windows CI builds before merging; that also clears `semver` and
   `css-what` moderates.
3. Update the Jest/dev tooling chain (`@jest/globals` 30.x and `dependency-cruiser`) in a separate tested change.
4. Replace the dev-only `eslint-plugin-react-compiler` when it ships a fixed `zod` range; the offered 0.0.0 downgrade is
   not useful.
5. Resolve the two unlicensed skill packs (license or removal) and record the decision here.
6. Re-run both audit commands after any dependency update. Exceptions expire 2027-03-31; renew only with a fresh review.

## Residual risk and evidence limits

- This pass ran on a Linux workspace; it did not build signed Windows, Android or web artifacts and has no signed
  release checksums. Reproducible build provenance and signed package verification remain release-pipeline and
  device-evidence work outside this document.
- The security gate enforces documented exceptions on the Core Audit workflow; it is not a signed security acceptance,
  not a penetration test, and not proof that the remaining moderate/native advisories are unreachable.
- CI for this change had not been observed when this file was written.
