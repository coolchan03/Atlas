# Atlas 0.0.246 / proposed 0.0.247 — comprehensive risk-based source audit
Baseline: 98aceff20b271c33be5ba28386221e29bc12bbd6 (published build 271).
Existing stability branch: 62ccb21166207dcb11766951cc75cb68da9a3600. All fixes must target that branch, never overwrite the older dirty checkout.

## Scope and method
- Automated source inventory and static pattern scan of 1,294 production files, 163,327 lines (TypeScript, Android and iOS native sources), 1,119 test files inventoried. Exact inventory and candidate locations: audit-246-static-inventory.json.
- Manual high-risk review: model loader/residency and native LiteRT, background queue and model restore, learning/exams and evidence controls, voice call state and end-of-speech, Long Run engine/storage/UI, document/Office/ZIP paths, protected chat/project storage, diagnostic logging, remote provider, download/model storage and build workflows. Reviewed prior audit/device checklists.
- Automated candidates: 424 ignored errors (172 files), 11 Promise.race sites (8 files), 46 whole-file read sites (26 files), 11 suspected sensitive log sites (6 files), 105 suppression sites (76 files), 99 storage writes (61 files), 35 public/other cleartext literals (9 files). No eval/new Function matches. Counts are heuristics, not a count of confirmed bugs.
- Not an exhaustive human review of every line or a device test. Full TypeScript/lint/Jest and signed native build must pass before release. Native physical crash, keyboard and voice behavior need phone/tablet logs and testing.

## Confirmed findings and remediation requirements
| ID | Severity | Evidence | Required remediation |
|---|---|---|---|
| A01 | Critical | documentService.resolveContentUri normalizes file URI under Documents; textFromPicked and savePersistentCopy delete when string differs | Track explicit ownership of temporary copy, never delete an original source, clean failed temp operations, test URI normalization |
| A02 | High | llmToolGeneration logs full prompts, completion objects and response previews; litert logs raw prompt/reply excerpts; httpClient logs malformed payload text; appLog persists release logs | Retain counts and timing only; remove raw payload/excerpts; note prior logs may still contain historic material |
| A03 | High | longrun/service.projectDocuments reads protected project when unlocked and copies plaintext into run; screen lists protected projects | Refuse protected source projects until encrypted run storage exists; avoid listing protected project titles; guard chat PIN protection if a retained Long Run would leave plaintext duplicate |
| A04 | High | LongRun store slices newest 20 entries on creation, discarding older runs including active/paused; remove while report saving may resurrect job | Explicit capacity limit, no silent eviction, refuse removal/export while driver is active, disable duplicate starts |
| A05 | High | LiteRT load timeout loses JS race while native engine may still initialize; warmup can hang indefinitely | Serialize unresolved native load cleanup, refuse overlapping retries, unload orphan context before new load. Device verification required; avoid unsafe blind native cancellation |
| A06 | High | learning/engine.ensureModel and ask explicitly require llama; same selected LiteRT model cannot answer learning/exams | Route through local LiteRT one-shot when applicable, use actual context length, preserve role/selection and stop semantics; test with LiteRT |
| A07 | High | safeExtract validates ZIP only after extraction; malformed archives can allocate disk before refusal | Reuse central-directory preflight with limits; update fake archive test fixtures to cover actual preflight and reject unsafe archive before unpacking |
| A08 | High | backgroundModel restore only checks llama generating and matches current configured background ID, not actual switched ID | Track displaced model identity and check actual chat/background activity before restore, test changing selection/failed loads |
| A09 | Medium | longRun model selector does not accept remote-only setup although study remote support exists; remote model calls bypass local background queue | Correct remote-only routing and queue ownership without sending protected data; test remote provider choice |
| A10 | Medium | documentService.readContent reads entire text before truncation, Long Run bypasses attachment size limit | Apply bounded text read/size guard across entry points; verify large input and truncation behavior |
| A11 | Medium | LongRun paused/resumed unreadable sources can preserve stale closing checks; same report name selection races | Invalidate stale closing outputs when results change, serialize report naming/export |
| A12 | Medium | voice call VAD first samples calibrate noise, no device evidence of automatic handoff; raw voice cloning quality unresolved | Test real recording levels, speech interruptions, warmup and clone audio on both devices; do not claim software-only proof |
| A13 | Medium | existing audit flags cleartext network allowance (local servers), native dependencies and incomplete route/device acceptance | Keep LAN support, verify transport boundaries and dependency advisories separately; never downgrade signed-release gates |
| A14 | Critical/High | Existing 0.0.247 patch: Vulkan crash key mismatch, early retry cleanup, failed forced-load resume, stuck generation, composer overlap, Long Run visibility/retries | Verify branch patches with automated regressions and real device checks; don't claim root cause of native process exit without logs |

## Release acceptance
- Fix the confirmed reproducible issues with regression tests, distinguish deferred issues needing native/device evidence.
- Run existing TypeScript, ESLint, all Jest, version, dependency and signed APK build gates. Review exact commit; no disabling checks.
- Preserve existing chats, settings, model selections, encryption and source files. No edits to dirty checkout or C drive.
- Publish only a successfully built signed artifact; record link, actual build/tag and known device limitations.

## Regression follow-up (2026-12-01)
The full core run on fee1b6f5: TypeScript and lint passed; 10917/10931 tests passed, 14 failed in six suites. Follow-up corrects test archive detection and workspace fixtures, keeps actual archive preflight in bundle tests, makes load diagnostics non-blocking, rejects unsupported ZIP paths and links, prevents pack-picker deletion of original files, and uses unique attachment IDs. This revision requires fresh verification; do not publish before green checks and signed native build.

## Additional safety follow-up
Preserve the per-request Ollama cancellation controller until stream completion; route grammar-free shaped background tasks to resident LiteRT; avoid logging prompt excerpts; retain source-project provenance and prevent PIN protection from implying that separate unencrypted Long Run records and exports are protected. Old runs may lack source-project provenance. Exported files need independent protection. Native/device tests remain required.

## Preventive follow-up (0.0.248 candidate)
- Voice: calibration missed very short utterances, invalid meter samples contaminated the floor, late speech callbacks could append to another stream, the default stream began before restoring the selected voice, and barge-in scheduled an untracked microphone restart. Serialize microphone startup and invalidate pending starts on cancel; restore recorder state on native errors. Tests cover cancellation, calibration and voice selection sequencing.
- Learning: judge-promoted and partial-credit answers could count as supported despite missing evidence. Recompute evidence from the original response, reject empty cited passages, version the scoring contract to preserve historical comparisons.
- Native loading: start llama timeout after the persistent crash breadcrumb is ready; keep LiteRT recovery blocked when native unload actually fails.
- Acceleration: respect user choices made during asynchronous hardware probing; attribute speed samples to the resident model, and exclude one-token warmup/tiny outputs. Real CPU/GPU/NPU benchmarks and cloned-voice audio verification remain device-dependent.
- Existing PIN guard prevents many new plaintext copies; complete encrypted Long Run storage and legacy provenance migration are separate work, not represented as finished here.

## Model readiness and native recovery follow-up
A shared native load gate now waits for timed-out text/image initialization to settle before cleaning up and refuses new resident allocations during recovery. Failed cleanup blocks new loads. LiteRT warmup is opt-in and memory-checked; GGUF warmup is inside the load completion boundary. LiteRT initialization and warmup are recorded in the existing crash guard. Android unload reports native release failures instead of reporting success. Real device logs and signed APK tests remain required.

## Long Run refinement
Added per-part disk checkpoints with instruction and source fingerprints, bounded larger-document reads, observed-duration estimates, task reordering while paused, per-document retry, duplicate-input annotations and stricter number matching. Incomplete closing passes are labeled explicitly. Protected runs remain restricted; encryption is not implemented by these changes. Corrected two TypeScript errors in the native load gate integration.
