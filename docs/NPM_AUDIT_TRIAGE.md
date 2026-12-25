# npm audit triage (23 December 2026; final candidate note 24 December 2026)

This file records the dependency advisories reported by `npm audit` for the current lockfile. It is a triage record, not a claim that the app is free of vulnerabilities. No blanket `npm audit fix --force` or untested major upgrade was applied.

## Counts

- All dependencies: 21 advisories (16 moderate, 5 high, 0 critical).
- Production dependencies (`npm audit --omit=dev`): 9 advisories (7 moderate, 2 high, 0 critical).

## Production advisories (shipped dependency graph)

| Package | Severity | Direct | Path | Fix offered by npm | Decision |
| --- | --- | --- | --- | --- | --- |
| `css-select` | high | no | `node-html-parser` -> `css-select`; `react-native-svg` -> `css-select` | none (`fixAvailable: false`) | Tracked; no safe upgrade available from this lockfile. `css-what` is the linked moderate advisory. |
| `domutils` | high | no | `css-select` -> `domutils` (advisories: deeply nested or wide documents cause CPU, quadratic scans, stack overflow) | none (`fixAvailable: false`) | Partial mitigation: untrusted HTML for `read_url` and external history import now goes through `src/utils/boundedHtml.ts` first (2M characters, depth 64, 30k elements, 16k tag characters) and response reads stop at a hard ceiling. The advisory stays in the lockfile; parser replacement or upstream fix is still needed. |
| `node-html-parser` | moderate | yes | direct dependency (pulls `css-select`) | major upgrade to `9.0.23` | Not applied in this pass. Bounded input and element limits now reduce hostile-input exposure; a tested upgrade is still needed. |
| `react-native-svg` | moderate | yes | direct dependency (pulls `css-select`/`css-what`) | none | Needs native Android/Windows build regression test before any replacement. |
| `react-native-reanimated` | moderate | yes | direct dependency (pulls `semver`) | available | Not applied in this pass; needs native build and animation regression tests. |
| `react-native-spotlight-tour` | moderate | yes | direct dependency (`react-native-svg`) | none | Tracked. |
| `react-native-worklets` | moderate | yes | direct dependency (pulls `semver`) | major upgrade to `0.15.0` | Needs reanimated/worklets native compatibility check. |
| `css-what` | moderate | no | `css-select` -> `css-what` | none | Tracked with `css-select`. |
| `semver` | moderate | no | `react-native-worklets` / `react-native-reanimated` | via worklets major upgrade | Tracked; ReDoS in range parsing. |

## Development-only advisories (not shipped in the Android or Windows app)

| Package | Severity | Path | Fix offered by npm | Decision |
| --- | --- | --- | --- | --- |
| `eslint-plugin-react-compiler` | high | direct dev dependency (pulls `zod`, `zod-validation-error`) | major downgrade to `0.0.0` | Not applied; the offered "fix" is not a useful upgrade. |
| `zod` | high | `eslint-plugin-react-compiler` -> `zod` | via downgrade of the plugin | Dev-only. |
| `zod-validation-error` | high | `eslint-plugin-react-compiler` -> `zod-validation-error` | via downgrade of the plugin | Dev-only. |
| `@jest/expect`, `@jest/globals`, `@jest/transform`, `babel-plugin-istanbul`, `test-exclude`, `glob`, `minimatch`, `jest-snapshot` | moderate | test runner chain | available | Dev/test only; left for a separate tested tooling update. |
| `dependency-cruiser` | moderate | direct dev dependency | available | Dev-only; left for a separate tested update. |

## Final candidate note (24 December 2026)

Code commit `7f95de3db76e3790a71196e27358ba180572b5d8` did not change `package-lock.json`. Counts remain 21 all-dependency advisories and 9 production (2 high). `src/utils/boundedHtml.ts` adds bounded size, nesting, element-count and tag-size checks before `node-html-parser`, strips scripts/styles/comments and caps response reads; `src/services/tools/handlers.ts` (`read_url`) and `src/imports/externalHistory.ts` use it. Tests: `__tests__/unit/services/tools/boundedHtml.test.ts` and `readUrlHtmlLimits.test.ts`. This is mitigation, not elimination or a signed security acceptance. The project still does not claim the advisories are fixed.

## Follow-up

1. Re-run both audit commands after any dependency update and keep this file current.
2. Check whether `node-html-parser` can move to a fixed release with page-reading regression tests, or add nesting/depth/size limits before parsing untrusted HTML.
3. Test native upgrades of `react-native-svg`, `react-native-reanimated`, `react-native-worklets` and `react-native-spotlight-tour` in the Android and Windows CI builds before merging.
4. Do not publish a stable release while reachable high production advisories are unexplained (finding F25).
