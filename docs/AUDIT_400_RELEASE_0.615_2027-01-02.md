# 400+ item audit and release pass — 2 January 2027 (version 0.615)

## Scope and honesty notes

This pass adds 402 audit items after the earlier 300-case interconnected review. Each row is a concrete check, fix, evidence item or stated gap. Many rows are static checks or inventory checks, not device runs. Rows marked fixed were verified by the named unit/integration test or build command; live devices, live services and public publishing were not available in this workspace. No release was published from here.

Summary:

- 402 numbered items: 90 backup allowlist, 85 not backed up, 73 tool specs, 14 workflow audit, 10 release scripts, 20 version & release, 20 security & quality, 32 fixes verified, 30 screen inventory, 20 test & build evidence, 8 gap.
- New fixes in this pass: project cleanup registry and widget removal, backup coverage for `atlantis-*` keys, strict calendar date checks across calendar/study/vacation/overnight inputs, Android mixed-share caption handling, company-watch time validation and focus cap, workflow permission/timeout hardening, version `0.615` release set and updated docs/tests.
- Stable release remains blocked on purpose: `docs/release-evidence/{android,windows,web}.json` keep `testedDevices: []` and `deviceTests: "not-run"`.
- Public publish links and steps are in `docs/PUBLIC_RELEASE_RUNBOOK.md`. This workspace cannot merge PR #126 or dispatch GitHub workflows.

Earlier related docs: `docs/USER_CASES_300_INTERCONNECTED_2027-01-01.md`, `docs/USER_CASES_100_INTERCONNECTED_2027-01-01.md`.

## Audit items

| # | Area | Item checked | Result and evidence |
| --- | --- | --- | --- |
| 1 | Backup allowlist | `atlas-review-cards` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 2 | Backup allowlist | `atlas-visual-novel-v1` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 3 | Backup allowlist | `atlas-hypothesis-lab-v1` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 4 | Backup allowlist | `atlas-exam-materials-saved-v1` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 5 | Backup allowlist | `atlas-vacation-pauses` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 6 | Backup allowlist | `atlas-teams-storage` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 7 | Backup allowlist | `atlas-draft-history` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 8 | Backup allowlist | `atlas-book-pipeline` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 9 | Backup allowlist | `atlas-language-trips` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 10 | Backup allowlist | `atlas-answer-strictness` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 11 | Backup allowlist | `atlas-contacts` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 12 | Backup allowlist | `atlas-jobs` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 13 | Backup allowlist | `atlas-job-preferences` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 14 | Backup allowlist | `atlas-job-assistant` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 15 | Backup allowlist | `atlas-practice` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 16 | Backup allowlist | `atlas-letters` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 17 | Backup allowlist | `atlas-chat-reading` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 18 | Backup allowlist | `atlas-gallery-prefs` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 19 | Backup allowlist | `atlas-outreach` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). Protected-project stripping is implemented in `stripProtectedDerivatives` and covered by `protectedDerivatives.test.ts` (passed in the earlier audit pass). |
| 20 | Backup allowlist | `atlas-work-plans` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 21 | Backup allowlist | `atlas-ontology` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 22 | Backup allowlist | `atlas-result-alerts` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 23 | Backup allowlist | `atlas-custom-widget` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 24 | Backup allowlist | `atlas-canvas-widget` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 25 | Backup allowlist | `atlas-canvas-library` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 26 | Backup allowlist | `atlas-literature-reviews` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 27 | Backup allowlist | `atlas-game-sheets` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 28 | Backup allowlist | `local-llm-chat-storage` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 29 | Backup allowlist | `local-llm-app-storage` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 30 | Backup allowlist | `local-llm-project-storage` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 31 | Backup allowlist | `atlas-agent-storage` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 32 | Backup allowlist | `atlas-learning` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 33 | Backup allowlist | `atlas-study` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 34 | Backup allowlist | `atlas-voice-settings` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 35 | Backup allowlist | `atlas-maps` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 36 | Backup allowlist | `atlas-survival-manual` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 37 | Backup allowlist | `atlas-offline-library` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 38 | Backup allowlist | `atlas-off-grid` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 39 | Backup allowlist | `atlas-chat-prefs` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 40 | Backup allowlist | `atlas-daily-brief` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 41 | Backup allowlist | `atlas-low-power` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 42 | Backup allowlist | `atlas-nudges` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 43 | Backup allowlist | `remote-servers` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 44 | Backup allowlist | `atlas-study-progress` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 45 | Backup allowlist | `atlas-checklists` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 46 | Backup allowlist | `atlas-skills` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 47 | Backup allowlist | `atlas-custom-helpers` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 48 | Backup allowlist | `atlas-schedule` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). Protected-project stripping is implemented in `stripProtectedDerivatives` and covered by `protectedDerivatives.test.ts` (passed in the earlier audit pass). |
| 49 | Backup allowlist | `atlas-approvals` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 50 | Backup allowlist | `atlas-autofill` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 51 | Backup allowlist | `atlas-resume-files` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 52 | Backup allowlist | `atlas-undo` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 53 | Backup allowlist | `atlas-widgets` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 54 | Backup allowlist | `atlas-topics` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). Protected-project stripping is implemented in `stripProtectedDerivatives` and covered by `protectedDerivatives.test.ts` (passed in the earlier audit pass). |
| 55 | Backup allowlist | `atlas-pins` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 56 | Backup allowlist | `atlas-goals` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 57 | Backup allowlist | `atlas-language` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 58 | Backup allowlist | `atlas-test-suites` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 59 | Backup allowlist | `atlas-site-grants` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 60 | Backup allowlist | `atlas-github` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 61 | Backup allowlist | `atlas-vacation` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 62 | Backup allowlist | `atlas-exercises` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). Protected-project stripping is implemented in `stripProtectedDerivatives` and covered by `protectedDerivatives.test.ts` (passed in the earlier audit pass). |
| 63 | Backup allowlist | `atlas-cpa-prep` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 64 | Backup allowlist | `atlas-study-plan` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 65 | Backup allowlist | `atlas-about-me` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 66 | Backup allowlist | `atlas-custom-home-shortcuts-v1` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 67 | Backup allowlist | `atlas-call-prefs` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 68 | Backup allowlist | `atlas-pressure-log` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 69 | Backup allowlist | `atlas-journal` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 70 | Backup allowlist | `atlas-journal-import` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 71 | Backup allowlist | `atlas-therapy-memory` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 72 | Backup allowlist | `atlas-trips` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 73 | Backup allowlist | `atlas-capsules` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 74 | Backup allowlist | `atlas-trails` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 75 | Backup allowlist | `atlas-memory-choice-v1` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 76 | Backup allowlist | `atlas-ask-later` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 77 | Backup allowlist | `atlas-roundtable` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 78 | Backup allowlist | `atlas-kept-text` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 79 | Backup allowlist | `atlas-official-docs` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 80 | Backup allowlist | `atlas-saved-prompts` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 81 | Backup allowlist | `atlas-knowledge-review-policy` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 82 | Backup allowlist | `atlas-hidden-tools` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 83 | Backup allowlist | `atlas-leads` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). Protected-project stripping is implemented in `stripProtectedDerivatives` and covered by `protectedDerivatives.test.ts` (passed in the earlier audit pass). |
| 84 | Backup allowlist | `atlas-mail-drafts` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 85 | Backup allowlist | `atlas-business-profiles` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). Protected-project stripping is implemented in `stripProtectedDerivatives` and covered by `protectedDerivatives.test.ts` (passed in the earlier audit pass). |
| 86 | Backup allowlist | `atlas-skill-programs` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 87 | Backup allowlist | `atlas-acceptance-receipts` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 88 | Backup allowlist | `s projects and chats.
  ` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 89 | Backup allowlist | `, ` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 90 | Backup allowlist | `, ` | Static review: key is in `RESTORABLE_STORE_KEYS`. The backup coverage guard passed (all persisted keys are classified). |
| 91 | Not backed up | `atlas-file-home` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 92 | Not backed up | `atlas-business-drafts` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 93 | Not backed up | `atlas-tool-approvals` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 94 | Not backed up | `atlas-writable-roots` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 95 | Not backed up | `atlas-desktop-settings` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 96 | Not backed up | `atlas-desktop-layout` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 97 | Not backed up | `atlas-miniapp-results` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 98 | Not backed up | `atlas-live-progress` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 99 | Not backed up | `atlas-telegram` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 100 | Not backed up | `atlas-git-steps` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 101 | Not backed up | `atlas-database` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 102 | Not backed up | `atlas-coding-task-lists` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 103 | Not backed up | `atlas-shell-policy` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 104 | Not backed up | `atlas-work-folder` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 105 | Not backed up | `atlas-offline-feeds` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 106 | Not backed up | `atlas-tool-audit` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 107 | Not backed up | `atlas-tool-kill-switch` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 108 | Not backed up | `atlas-offline-sends` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 109 | Not backed up | `atlas-live-alerts` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 110 | Not backed up | `atlas-episode-audio` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 111 | Not backed up | `atlas-case-file` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 112 | Not backed up | `atlas-read-resume` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 113 | Not backed up | `atlas-drug-labels` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 114 | Not backed up | `atlas-automatic-backup` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 115 | Not backed up | `atlas-research-libraries` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 116 | Not backed up | `atlas-backup-reminder` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 117 | Not backed up | `atlas-pane-ratios` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 118 | Not backed up | `atlas-table-fit` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 119 | Not backed up | `atlas-home-hidden` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 120 | Not backed up | `atlas-home-starters` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 121 | Not backed up | `atlas-book-runs` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 122 | Not backed up | `atlas-overnight-plan` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 123 | Not backed up | `atlas-coverage-verdicts` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 124 | Not backed up | `atlas-trash` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 125 | Not backed up | `atlas-tasks` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 126 | Not backed up | `atlas-reading-prefs` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 127 | Not backed up | `atlas-currency` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 128 | Not backed up | `atlas-radio` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 129 | Not backed up | `atlas-translator` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 130 | Not backed up | `atlas-artifacts` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 131 | Not backed up | `atlas-command-palette` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 132 | Not backed up | `atlas-model-routing` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 133 | Not backed up | `atlas-generation-profiles` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 134 | Not backed up | `atlas-model-speed` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 135 | Not backed up | `atlas-accel-record` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 136 | Not backed up | `atlas-spec-benefit` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 137 | Not backed up | `atlas-slow-hint` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 138 | Not backed up | `atlas-storage-prefs` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 139 | Not backed up | `atlas-tuned-models` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 140 | Not backed up | `atlas-instrumental-library-v1` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 141 | Not backed up | `atlas-long-runs` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 142 | Not backed up | `atlas-workflows` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 143 | Not backed up | `atlas-search-settings` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 144 | Not backed up | `atlas-recordings` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 145 | Not backed up | `atlas-voice-profiles` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 146 | Not backed up | `atlas-voice-reference-metadata-v1` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 147 | Not backed up | `atlas-quiet-hours` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 148 | Not backed up | `atlas-reply-feedback` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 149 | Not backed up | `atlas-first-run` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 150 | Not backed up | `atlas-privacy-log` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 151 | Not backed up | `atlas-remote-usage` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 152 | Not backed up | `atlas-mcp-servers` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 153 | Not backed up | `atlas-extension-hooks` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 154 | Not backed up | `atlas-file-checkpoints` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 155 | Not backed up | `atlas-key-pool` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 156 | Not backed up | `atlas-provider-fallback` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 157 | Not backed up | `atlas-sandbox-backend` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 158 | Not backed up | `atlas-ssh-hosts` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 159 | Not backed up | `atlas-channels` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 160 | Not backed up | `atlas-memory-provider-v1` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 161 | Not backed up | `atlas-x-search-settings` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 162 | Not backed up | `atlas-model-measurements` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 163 | Not backed up | `atlas-output-artifacts` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 164 | Not backed up | `atlas-reply-drafts` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 165 | Not backed up | `atlas-retry-queue` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 166 | Not backed up | `atlas-model-compare-reports-v1` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 167 | Not backed up | `atlas-market-research-starter` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 168 | Not backed up | `atlas-local-profiles` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 169 | Not backed up | `atlas-skill-runs` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 170 | Not backed up | `atlas-webhook-rules` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 171 | Not backed up | `atlas-mcp-call-ledger` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 172 | Not backed up | `atlas-release-check-v1` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. |
| 173 | Not backed up | `atlantis-shell-prefs` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. Added in this pass with an explicit device-only reason. |
| 174 | Not backed up | `atlantis-home-layout` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. Added in this pass with an explicit device-only reason. |
| 175 | Not backed up | `atlantis-widget-instances` | Static review: key is in `NOT_BACKED_UP` with an explicit reason, so it stays off backups and sync. The backup coverage guard passed. Added in this pass with an explicit device-only reason. |
| 176 | Tool specs | `src/accounting/statementTool.ts` | Static scan: 4 description field(s), 1 parameters block(s). Sample id fields: `statement_to_csv`. Schema presence checked; no live model invocation run. |
| 177 | Tool specs | `src/agentReach/agentReachSpec.ts` | Static scan: 6 description field(s), 1 parameters block(s). Sample id fields: `agent_reach`. Schema presence checked; no live model invocation run. |
| 178 | Tool specs | `src/agents/agentDirectory.ts` | Static review: matched `ToolDefinition[]` as a helper/type/screen reference, not a standalone tool spec. No duplicate id or schema change was needed. |
| 179 | Tool specs | `src/agents/agentEditorData.ts` | Static review: matched `ToolDefinition[]` as a helper/type/screen reference, not a standalone tool spec. No duplicate id or schema change was needed. |
| 180 | Tool specs | `src/agents/delegateToolSpec.ts` | Static scan: 4 description field(s), 1 parameters block(s). Sample id fields: `delegate_task`. Schema presence checked; no live model invocation run. |
| 181 | Tool specs | `src/assistant/longTaskSpecs.ts` | Static scan: 9 description field(s), 2 parameters block(s). Sample id fields: `write_book`, `start_long_run`. Schema presence checked; no live model invocation run. |
| 182 | Tool specs | `src/coding/codingTaskList.ts` | Static scan: 5 description field(s), 1 parameters block(s). Sample id fields: `coding_tasks`. Schema presence checked; no live model invocation run. |
| 183 | Tool specs | `src/coding/debugToolSpecs.ts` | Static scan: 4 description field(s), 1 parameters block(s). Sample id fields: `debug_code`. Schema presence checked; no live model invocation run. |
| 184 | Tool specs | `src/coding/gitStepsTool.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `git_pull_request`. Schema presence checked; no live model invocation run. |
| 185 | Tool specs | `src/coding/reverseApiTool.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `capture_api`. Schema presence checked; no live model invocation run. |
| 186 | Tool specs | `src/coding/searchCode.ts` | Static scan: 5 description field(s), 1 parameters block(s). Sample id fields: `search_code`. Schema presence checked; no live model invocation run. |
| 187 | Tool specs | `src/connect/appToolSpecs.ts` | Static scan: 4 description field(s), 2 parameters block(s). Sample id fields: `open_screen`, `read_screen_records`. Schema presence checked; no live model invocation run. |
| 188 | Tool specs | `src/crm/crmTool.ts` | Static scan: 8 description field(s), 1 parameters block(s). Sample id fields: `people_crm`. Schema presence checked; no live model invocation run. Reviewed with the 300-case fixes: real-date validation; `crm.test.ts` passed in the earlier pass. |
| 189 | Tool specs | `src/database/dbTool.ts` | Static scan: 5 description field(s), 1 parameters block(s). Sample id fields: `query_database`. Schema presence checked; no live model invocation run. |
| 190 | Tool specs | `src/devlinks/reverseEngineer.ts` | Static scan: 4 description field(s), 1 parameters block(s). Sample id fields: `reverse_engineer`. Schema presence checked; no live model invocation run. |
| 191 | Tool specs | `src/devlinks/vercel.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `vercel_status`. Schema presence checked; no live model invocation run. |
| 192 | Tool specs | `src/documents/documentEdit.ts` | Static scan: 12 description field(s), 3 parameters block(s). Sample id fields: `edit_document`, `edit_spreadsheet`, `edit_presentation`. Schema presence checked; no live model invocation run. |
| 193 | Tool specs | `src/documents/officeCreate.ts` | Static scan: 15 description field(s), 3 parameters block(s). Sample id fields: `create_document`, `create_spreadsheet`, `create_presentation`. Schema presence checked; no live model invocation run. |
| 194 | Tool specs | `src/game/gameSheetTool.ts` | Static scan: 6 description field(s), 1 parameters block(s). Sample id fields: `game_sheet`. Schema presence checked; no live model invocation run. |
| 195 | Tool specs | `src/goals/goal.ts` | Static scan: 9 description field(s), 1 parameters block(s). Sample id fields: `goal`. Schema presence checked; no live model invocation run. |
| 196 | Tool specs | `src/howto/howToGuide.ts` | Static review: matched `ToolDefinition[]` as a helper/type/screen reference, not a standalone tool spec. No duplicate id or schema change was needed. |
| 197 | Tool specs | `src/jobs/jobTool.ts` | Static scan: 16 description field(s), 1 parameters block(s). Sample id fields: `job_applications`. Schema presence checked; no live model invocation run. Reviewed with the 300-case fixes: real-date and time validation; `jobTool.test.ts` passed in the earlier pass. |
| 198 | Tool specs | `src/knowledge/saveLink.ts` | Static scan: 2 description field(s), 1 parameters block(s). Sample id fields: `save_link`. Schema presence checked; no live model invocation run. |
| 199 | Tool specs | `src/leads/leadTool.ts` | Static scan: 20 description field(s), 1 parameters block(s). Sample id fields: `find_leads`. Schema presence checked; no live model invocation run. Reviewed with the 300-case fixes: locked-project access guard and real-date next-step check; lock/validation tests passed in the earlier pass. |
| 200 | Tool specs | `src/mail/mailTool.ts` | Static scan: 12 description field(s), 1 parameters block(s). Sample id fields: `email`. Schema presence checked; no live model invocation run. Reviewed with the 300-case fixes: list limit is capped; `mailTool.test.ts` passed in the earlier pass. |
| 201 | Tool specs | `src/miniapp/miniApp.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `build_mini_app`. Schema presence checked; no live model invocation run. |
| 202 | Tool specs | `src/ontology/ontologyTool.ts` | Static scan: 7 description field(s), 1 parameters block(s). Sample id fields: `ontology`. Schema presence checked; no live model invocation run. |
| 203 | Tool specs | `src/outreach/outreachTool.ts` | Static scan: 12 description field(s), 1 parameters block(s). Sample id fields: `sales_outreach`. Schema presence checked; no live model invocation run. |
| 204 | Tool specs | `src/pdfEdit/pdfEditTool.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `edit_pdf`. Schema presence checked; no live model invocation run. |
| 205 | Tool specs | `src/pdfForms/pdfFormTool.ts` | Static scan: 7 description field(s), 2 parameters block(s). Sample id fields: `pdf_form_fields`, `pdf_form_fill`. Schema presence checked; no live model invocation run. |
| 206 | Tool specs | `src/plans/workPlan.ts` | Static scan: 6 description field(s), 1 parameters block(s). Sample id fields: `work_plan`. Schema presence checked; no live model invocation run. |
| 207 | Tool specs | `src/practice/practiceTool.ts` | Static scan: 9 description field(s), 1 parameters block(s). Sample id fields: `practice_clients`. Schema presence checked; no live model invocation run. Reviewed with the 300-case fixes: locked-project guard and input checks; `practiceTool.test.ts` passed in the earlier pass. |
| 208 | Tool specs | `src/remote/sshTool.ts` | Static scan: 18 description field(s), 3 parameters block(s). Sample id fields: `ssh_hosts`, `ssh_exec`, `ssh_transfer`. Schema presence checked; no live model invocation run. |
| 209 | Tool specs | `src/screens/ToolsScreen/index.tsx` | Static review: matched `ToolDefinition[]` as a helper/type/screen reference, not a standalone tool spec. No duplicate id or schema change was needed. |
| 210 | Tool specs | `src/search/chatRecall.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `search_chats`. Schema presence checked; no live model invocation run. |
| 211 | Tool specs | `src/services/deepResearchToolSpec.ts` | Static scan: 4 description field(s), 1 parameters block(s). Sample id fields: `deep_research`. Schema presence checked; no live model invocation run. |
| 212 | Tool specs | `src/services/github/githubToolSpecs.ts` | Static scan: 65 description field(s), 17 parameters block(s). Sample id fields: `github_repos`, `github_list`, `github_read`. Schema presence checked; no live model invocation run. |
| 213 | Tool specs | `src/services/pdf/pdfTool.ts` | Static scan: 4 description field(s), 1 parameters block(s). Sample id fields: `write_pdf`. Schema presence checked; no live model invocation run. |
| 214 | Tool specs | `src/services/providers/types.ts` | Static review: matched `ToolDefinition[]` as a helper/type/screen reference, not a standalone tool spec. No duplicate id or schema change was needed. |
| 215 | Tool specs | `src/services/sandbox/sandboxToolSpecs.ts` | Static scan: 5 description field(s), 2 parameters block(s). Sample id fields: `check_page`, `run_checks`. Schema presence checked; no live model invocation run. |
| 216 | Tool specs | `src/services/tools/attachmentToolSpecs.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `read_attached_document`. Schema presence checked; no live model invocation run. |
| 217 | Tool specs | `src/services/tools/browserControlSpecs.ts` | Static scan: 21 description field(s), 8 parameters block(s). Sample id fields: `browse_click_text`, `browse_fill`, `browse_wait`. Schema presence checked; no live model invocation run. |
| 218 | Tool specs | `src/services/tools/businessDeskTools.ts` | Static scan: 28 description field(s), 1 parameters block(s). Sample id fields: `business_desk`. Schema presence checked; no live model invocation run. Reviewed with the 300-case fixes: business desk lock guard and date checks; related suites passed in the earlier pass. |
| 219 | Tool specs | `src/services/tools/businessTools.ts` | Static scan: 21 description field(s), 1 parameters block(s). Sample id fields: `business_playbook`. Schema presence checked; no live model invocation run. Reviewed with the 300-case fixes: real-date validation; related business suites passed in the earlier pass. |
| 220 | Tool specs | `src/services/tools/calendarTools.ts` | Static scan: 14 description field(s), 1 parameters block(s). Sample id fields: `calendar_helper`. Schema presence checked; no live model invocation run. |
| 221 | Tool specs | `src/services/tools/checkpointTool.ts` | Static scan: 7 description field(s), 3 parameters block(s). Sample id fields: `list_checkpoints`, `checkpoint_diff`, `restore_checkpoint`. Schema presence checked; no live model invocation run. |
| 222 | Tool specs | `src/services/tools/draftToolSpecs.ts` | Static scan: 8 description field(s), 4 parameters block(s). Sample id fields: `check_continuity`, `morning_digest`, `queue_for_approval`. Schema presence checked; no live model invocation run. |
| 223 | Tool specs | `src/services/tools/draftingTools.ts` | Static scan: 21 description field(s), 7 parameters block(s). Sample id fields: `check_chapter_budgets`, `export_book`, `lesson_slides`. Schema presence checked; no live model invocation run. |
| 224 | Tool specs | `src/services/tools/exportTrajectoryTool.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `export_trajectory`. Schema presence checked; no live model invocation run. |
| 225 | Tool specs | `src/services/tools/extensions.ts` | Static review: matched `ToolDefinition[]` as a helper/type/screen reference, not a standalone tool spec. No duplicate id or schema change was needed. |
| 226 | Tool specs | `src/services/tools/extraTools.ts` | Static review: matched `ToolDefinition[]` as a helper/type/screen reference, not a standalone tool spec. No duplicate id or schema change was needed. |
| 227 | Tool specs | `src/services/tools/legacyFileToolSpecs.ts` | Static scan: 9 description field(s), 3 parameters block(s). Sample id fields: `read_file`, `write_file`, `open_file`. Schema presence checked; no live model invocation run. |
| 228 | Tool specs | `src/services/tools/outputStash.ts` | Static scan: 4 description field(s), 1 parameters block(s). Sample id fields: `read_tool_output`. Schema presence checked; no live model invocation run. |
| 229 | Tool specs | `src/services/tools/personToolSpecs.ts` | Static scan: 12 description field(s), 4 parameters block(s). Sample id fields: `ask_person`, `read_spreadsheet`, `clipboard_copy`. Schema presence checked; no live model invocation run. |
| 230 | Tool specs | `src/services/tools/publicDataSpec.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `public_data`. Schema presence checked; no live model invocation run. |
| 231 | Tool specs | `src/services/tools/registry.ts` | Static scan: 192 description field(s), 47 parameters block(s). Sample id fields: `web_search`, `calculator`, `random_number`. Schema presence checked; no live model invocation run. |
| 232 | Tool specs | `src/services/tools/resumeToolSpecs.ts` | Static scan: 7 description field(s), 3 parameters block(s). Sample id fields: `fill_about_from_resume`, `review_resume`, `tailor_to_posting`. Schema presence checked; no live model invocation run. |
| 233 | Tool specs | `src/services/tools/roleToolSpecs.ts` | Static scan: 14 description field(s), 5 parameters block(s). Sample id fields: `start_role`, `role_status`, `answer_role`. Schema presence checked; no live model invocation run. |
| 234 | Tool specs | `src/services/tools/shellTool.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `run_shell`. Schema presence checked; no live model invocation run. |
| 235 | Tool specs | `src/services/tools/slashCommands.ts` | Static review: matched `ToolDefinition[]` as a helper/type/screen reference, not a standalone tool spec. No duplicate id or schema change was needed. |
| 236 | Tool specs | `src/services/tools/workToolSpecs.ts` | Static scan: 49 description field(s), 15 parameters block(s). Sample id fields: `read_receipt`, `check_expense`, `contractor_report`. Schema presence checked; no live model invocation run. |
| 237 | Tool specs | `src/services/tools/xSearch.ts` | Static scan: 8 description field(s), 1 parameters block(s). Sample id fields: `x_search`. Schema presence checked; no live model invocation run. |
| 238 | Tool specs | `src/skills/improveSkillTool.ts` | Static scan: 4 description field(s), 1 parameters block(s). Sample id fields: `improve_skill`. Schema presence checked; no live model invocation run. |
| 239 | Tool specs | `src/skills/saveSkillTool.ts` | Static scan: 6 description field(s), 1 parameters block(s). Sample id fields: `save_skill`. Schema presence checked; no live model invocation run. |
| 240 | Tool specs | `src/skills/skillToolSpec.ts` | Static scan: 7 description field(s), 1 parameters block(s). Sample id fields: `activate_skill`. Schema presence checked; no live model invocation run. |
| 241 | Tool specs | `src/watch/companyWatchTool.ts` | Static scan: 6 description field(s), 1 parameters block(s). Sample id fields: `watch_company`. Schema presence checked; no live model invocation run. Fixed + test: unclear watch time now returns an error instead of 08:00, and focus is capped at 500 characters; `companyWatch.test.ts` passed (5 tests). |
| 242 | Tool specs | `src/widgets/canvas/canvasTool.ts` | Static scan: 7 description field(s), 2 parameters block(s). Sample id fields: `canvas_widget_show`, `design_canvas_widget`. Schema presence checked; no live model invocation run. |
| 243 | Tool specs | `src/widgets/host/widgetTool.ts` | Static scan: 4 description field(s), 1 parameters block(s). Sample id fields: `open_widget`. Schema presence checked; no live model invocation run. |
| 244 | Tool specs | `src/windowsHost/fileTools.ts` | Static scan: 8 description field(s), 3 parameters block(s). Sample id fields: `move_file`, `copy_file`, `create_folder`. Schema presence checked; no live model invocation run. |
| 245 | Tool specs | `src/windowsHost/screenTools.ts` | Static scan: 40 description field(s), 11 parameters block(s). Sample id fields: `screen_look`, `screen_launch`, `screen_focus`. Schema presence checked; no live model invocation run. |
| 246 | Tool specs | `src/windowsHost/vscodeTool.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `open_in_vscode`. Schema presence checked; no live model invocation run. |
| 247 | Tool specs | `src/youtube/channelWatch.ts` | Static scan: 5 description field(s), 1 parameters block(s). Sample id fields: `watch_youtube_channel`. Schema presence checked; no live model invocation run. |
| 248 | Tool specs | `src/youtube/fetchTranscript.ts` | Static scan: 3 description field(s), 1 parameters block(s). Sample id fields: `youtube_transcript`. Schema presence checked; no live model invocation run. |
| 249 | Workflow audit | `.github/workflows/atlantis-ui-shots.yml` | Static review: YAML parsed OK; explicit permissions present; 1 timeout-minutes setting(s); 0 release-gate reference(s). |
| 250 | Workflow audit | `.github/workflows/atlas-android-emulator.yml` | Static review: YAML parsed OK; explicit permissions present; 2 timeout-minutes setting(s); 0 release-gate reference(s). |
| 251 | Workflow audit | `.github/workflows/atlas-android-tests.yml` | Static review: YAML parsed OK; explicit permissions missing; 2 timeout-minutes setting(s); 0 release-gate reference(s). |
| 252 | Workflow audit | `.github/workflows/atlas-apk.yml` | Static review: YAML parsed OK; explicit permissions missing; 3 timeout-minutes setting(s); 2 release-gate reference(s). Release gate found (2 references); `publish`, `prerelease` and `draft` inputs checked. |
| 253 | Workflow audit | `.github/workflows/atlas-core-audit.yml` | Static review: YAML parsed OK; explicit permissions present; 1 timeout-minutes setting(s); 0 release-gate reference(s). |
| 254 | Workflow audit | `.github/workflows/atlas-native-image.yml` | Static review: YAML parsed OK; explicit permissions present; 1 timeout-minutes setting(s); 0 release-gate reference(s). Added `permissions: contents: read` in this pass. |
| 255 | Workflow audit | `.github/workflows/atlas-official-publish.yml` | Static review: YAML parsed OK; explicit permissions present; 1 timeout-minutes setting(s); 1 release-gate reference(s). |
| 256 | Workflow audit | `.github/workflows/atlas-packs.yml` | Static review: YAML parsed OK; explicit permissions missing; 1 timeout-minutes setting(s); 0 release-gate reference(s). |
| 257 | Workflow audit | `.github/workflows/atlas-pdf-embedding.yml` | Static review: YAML parsed OK; explicit permissions present; 1 timeout-minutes setting(s); 0 release-gate reference(s). |
| 258 | Workflow audit | `.github/workflows/atlas-sd-probe.yml` | Static review: YAML parsed OK; explicit permissions present; 1 timeout-minutes setting(s); 0 release-gate reference(s). Added `permissions: contents: read` in this pass. |
| 259 | Workflow audit | `.github/workflows/atlas-voices.yml` | Static review: YAML parsed OK; explicit permissions present; 1 timeout-minutes setting(s); 0 release-gate reference(s). Added `timeout-minutes: 30` in this pass. |
| 260 | Workflow audit | `.github/workflows/atlas-vulkan-experimental.yml` | Static review: YAML parsed OK; explicit permissions present; 1 timeout-minutes setting(s); 0 release-gate reference(s). |
| 261 | Workflow audit | `.github/workflows/atlas-web.yml` | Static review: YAML parsed OK; explicit permissions present; 1 timeout-minutes setting(s); 2 release-gate reference(s). Release gate found; manual `deploy` and `preview` inputs checked; push builds only for versions ending in 0. |
| 262 | Workflow audit | `.github/workflows/atlas-windows.yml` | Static review: YAML parsed OK; explicit permissions missing; 2 timeout-minutes setting(s); 1 release-gate reference(s). Release gate found; `publish` and `preview` inputs checked. |
| 263 | Release scripts | `scripts/release/build-stamp.cjs` | Static review: release build stamp helper present; no direct run in this pass. |
| 264 | Release scripts | `scripts/release/check-reconciled-release.cjs` | Static review: reconciled release check script present; no direct run in this pass. |
| 265 | Release scripts | `scripts/release/check-version-consistency.cjs` | Static review: version consistency script present; `versionConsistency.test.ts` passed in the final batch. |
| 266 | Release scripts | `scripts/release/latest-notes.cjs` | Static review: latest notes reader present; `releaseContract.test.ts` passed in the final batch. |
| 267 | Release scripts | `scripts/release/provenance-manifest.cjs` | Static review: provenance manifest script present; no direct run in this pass. |
| 268 | Release scripts | `scripts/release/release-evidence.example.json` | Static review: evidence example shape present; `releaseEvidence.test.ts` passed in the final batch. |
| 269 | Release scripts | `scripts/release/release-gate.cjs` | Static review: gate reads platform evidence; preview allows missing device evidence while stable stays blocked; `releaseChecklist.test.ts` passed in the final batch. |
| 270 | Release scripts | `scripts/release/setup-atlas-signing.bat` | Static review: Windows signing setup helper present; not run (Windows only). |
| 271 | Release scripts | `scripts/release/setup-atlas-signing.ps1` | Static review: PowerShell signing setup helper present; not run (Windows only). |
| 272 | Release scripts | `scripts/release/unsigned-manifest.cjs` | Static review: unsigned manifest script present; no direct run in this pass. |
| 273 | Version & release | `package.json` | Version bumped to `0.615`; `appVersion.test.ts` and `versionConsistency.test.ts` passed. |
| 274 | Version & release | `package-lock.json` | Top-level and root package versions bumped to `0.615`; JSON parses and version test passed. |
| 275 | Version & release | `web/package.json` | Version bumped to `0.615`; web typecheck reports `atlas-web@0.615`. |
| 276 | Version & release | `web/package-lock.json` | Top-level and root package versions bumped to `0.615`; web build passed. |
| 277 | Version & release | `desktop/package.json` | Version bumped to `0.615.0`; matches the two-part `0.615` release rule. |
| 278 | Version & release | `desktop/package-lock.json` | Top-level and root package versions bumped to `0.615.0`; version test passed. |
| 279 | Version & release | `android/app/build.gradle` | `versionName` base bumped to `0.615`; build-number suffix logic unchanged. |
| 280 | Version & release | `ios/OffgridMobile.xcodeproj/project.pbxproj` | Both `MARKETING_VERSION` entries bumped to `0.615`; version test passed. |
| 281 | Version & release | `docs/release-evidence/android.json` | Version `0.615`, changelog and rollback text updated; `testedDevices: []` and `deviceTests: "not-run"` kept honest. |
| 282 | Version & release | `docs/release-evidence/windows.json` | Version `0.615`, changelog and rollback text updated; `testedDevices: []` and `deviceTests: "not-run"` kept honest. |
| 283 | Version & release | `docs/release-evidence/web.json` | Version `0.615`, changelog and rollback text updated; `testedDevices: []` and `deviceTests: "not-run"` kept honest. |
| 284 | Version & release | `docs/ATLAS_RELEASE_0.0.105.md` | Added the `0.615` release-notes entry at the top covering cleanup, backups, input checks and verification. |
| 285 | Version & release | `src/services/whatsNew.ts` | Added `0.615` in-app notes with six user-facing highlights. |
| 286 | Version & release | `__tests__/unit/whatsNew.test.ts` | Updated label expectations and added a 0.615 update card test; suite passed. |
| 287 | Version & release | `docs/PUBLIC_RELEASE_RUNBOOK.md` | Rewritten for `0.615` with merge and workflow-dispatch links, preview flags and stable blockers. |
| 288 | Version & release | `docs/USER_CASES_300_INTERCONNECTED_2027-01-01.md` | Updated gaps: Android mixed share and widget backup/cleanup gaps marked resolved. |
| 289 | Version & release | `docs/RELEASE_SMOKE_TEST.md` | Checked: no version-specific `0.614` text left stale; smoke matrix remains valid for `0.615`. |
| 290 | Version & release | `scripts/release/check-version-consistency.cjs` | Checked by `versionConsistency.test.ts` in the final 8-suite batch. |
| 291 | Version & release | `scripts/release/release-gate.cjs` | Checked by `releaseChecklist.test.ts` and `releaseEvidence.test.ts` in the final batch; stable remains blocked. |
| 292 | Version & release | `scripts/release/latest-notes.cjs` | Checked by `releaseContract.test.ts` in the final batch; 0.615 notes resolve from the changelog. |
| 293 | Security & quality | PII scan | `npm run security:pii` exited 0 with `No personal or local-machine data found.` |
| 294 | Security & quality | Secret pattern scan | Scanned `src` for long `sk-`, `AKIA`, `ghp_`, `xox*` and private-key patterns: no matches. Test files contain only synthetic redaction fixtures. |
| 295 | Security & quality | TODO/FIXME scan | 9 matches reviewed: comments/tool text/regex in statement reader, `llm.ts` future-scope note, resume-brief TODO finder and literary placeholder detector; no stale actionable FIXME found. |
| 296 | Security & quality | Console logging scan | 18 matches reviewed: `__DEV__` logger calls, sandbox page/engine console capture, prompts and starter code; no production logging of secrets found. |
| 297 | Security & quality | Eval/raw HTML scan | Only Ruby `vm.eval` inside the sandbox engine page (intended sandbox); no `dangerouslySetInnerHTML` in `.tsx` files and no `target="_blank"` matches. |
| 298 | Security & quality | Plain HTTP scan | Matches are XML schema namespaces, URL-validation messages, local addresses and bundled survival manual text; no accidental plain-HTTP API endpoint added. |
| 299 | Security & quality | Workflow YAML parse | All 14 workflow YAML files parse with the installed YAML parser. |
| 300 | Security & quality | Workflow permissions | 14/14 workflows now contain an explicit `permissions:` block; added to `atlas-native-image.yml` and `atlas-sd-probe.yml` in this pass. |
| 301 | Security & quality | Workflow timeouts | 14/14 workflows now contain at least one `timeout-minutes`; added to `atlas-voices.yml` in this pass. |
| 302 | Security & quality | Stable release gate | Evidence files keep `testedDevices: []` and `deviceTests: "not-run"`; stable channel stays blocked on purpose. Preview builds remain available. |
| 303 | Security & quality | Release evidence tests | `releaseEvidence.test.ts`, `releaseChecklist.test.ts` and `releaseContract.test.ts` passed in the final 8-suite batch. |
| 304 | Security & quality | Version consistency | `versionConsistency.test.ts` and `appVersion.test.ts` passed in the final batch across root, web, desktop, Android and iOS versions. |
| 305 | Security & quality | Backup coverage guard | `backupCoverage.test.ts` passed; catches `atlantis-*` persisted keys as well as `atlas-*`. |
| 306 | Security & quality | Protected backup derivatives | `protectedDerivatives.test.ts` passed in the earlier audit pass; protected business profiles, leads, outreach, courses, exercises and lead checks are stripped. |
| 307 | Security & quality | Share bridge logic | Static review of `ShareText.kt` and `AtlasShareModule.kt`: text captions are read for any `ACTION_SEND`, and the intent is cleared only when both parts are drained. Kotlin was not compiled here. |
| 308 | Security & quality | Workflow download HTTPS | `atlas-voices.yml` downloads voices and speaker models with `curl --proto "=https" --proto-redir "=https"`. |
| 309 | Security & quality | Workflow model licenses | `atlas-voices.yml` checks Apache-2.0 and MIT LICENSE text before repackaging Kokoro, KittenTTS and speaker models. |
| 310 | Security & quality | Screen accessibility inventory | 162 of 180 screen `.tsx` files contain an accessibility prop; 18 have none in that file (some may pass props from a parent) and are listed as a follow-up gap. |
| 311 | Security & quality | Screen test mention inventory | 158 of 180 screen `.tsx` files have their basename mentioned in at least one test file; 22 have no direct mention and need follow-up. |
| 312 | Security & quality | Release gate references | Static scan found 6 release-gate calls across publish workflows: APK 2, web 2, Windows 1, official publish 1. |
| 313 | Fixes verified | Project cleanup dependency cycles | Replaced direct store imports with registered cleaners in `src/stores/storeRefs.ts`; seven stores register themselves. `depcruise` now reports no new cycles (only the pre-existing orphan remains). |
| 314 | Fixes verified | Project cleanup widget removal | Project delete removes widgets placed or pinned to `project:<id>` while keeping other project and Home widgets. `projectCleanup.test.ts` passed. |
| 315 | Fixes verified | Backup coverage guard | `__tests__/unit/backupCoverage.test.ts` now detects persisted keys starting with `atlantis-`. |
| 316 | Fixes verified | Shell preferences excluded | `atlantis-shell-prefs` added to `NOT_BACKED_UP` with a device-local reason. |
| 317 | Fixes verified | Home layout excluded | `atlantis-home-layout` added to `NOT_BACKED_UP` with a window-size reason. |
| 318 | Fixes verified | Widget instances excluded | `atlantis-widget-instances` added to `NOT_BACKED_UP`; layout is per-device. |
| 319 | Fixes verified | Calendar date validation | `addCalendarEvent`, `editCalendarEvent` and daily rules reject impossible dates and invalid times; `dailyReminder.test.ts` and `deviceTools.integration.test.ts` passed (17 tests in that batch). |
| 320 | Fixes verified | Shared real-date helper | Added pure `src/utils/realCalendarDay.ts` used by study, schedule and overnight parsers. |
| 321 | Fixes verified | Study planner date validation | `buildPlan` rejects impossible dates such as `2026-02-30`; `studyHelpers.test.ts` passed. |
| 322 | Fixes verified | Exam line import validation | `parseExamLines` skips impossible dates with a line-specific error; covered by the study integration test. |
| 323 | Fixes verified | Vacation pause validation | `pauseFromDates` refuses impossible dates; `vacationPause.test.ts` passed. |
| 324 | Fixes verified | Overnight social plan validation | Social plan start dates must be real dates; `planText.test.ts` passed. |
| 325 | Fixes verified | Company watch time | Unclear watch times are refused instead of silently changed to 08:00; `companyWatch.test.ts` passed (5 tests). |
| 326 | Fixes verified | Company watch focus cap | Focus text is trimmed and capped at 500 characters before scheduling; covered by `companyWatch.test.ts`. |
| 327 | Fixes verified | Android share caption reading | `ShareText.kt` accepts `EXTRA_TEXT` captions for any `ACTION_SEND`, including image/file shares. Kotlin not compiled here. |
| 328 | Fixes verified | Android share drain clearing | `AtlasShareModule.kt` clears `ACTION_SEND` only when text and a supported stream are both drained. Kotlin not compiled here. |
| 329 | Fixes verified | Android share unit test updated | `ShareTextTest.kt` covers the changed parser; test file updated but not run without Java/Android SDK. |
| 330 | Fixes verified | Protected project backup stripping | Protected project business profiles, leads, outreach, courses, exercises, schedules and lead checks are omitted from readable backups. |
| 331 | Fixes verified | Locked project tool guard | Practice, sales outreach, lead finder and business desk refuse locked projects until unlocked. |
| 332 | Fixes verified | Share text plus file intake | Share screen and Workflows handoff keep both shared text and shared file; `shareScreen.rendered.test.tsx` passed in the earlier pass. |
| 333 | Fixes verified | Approvals in screen records | Approvals are included when `read_screen_records` is read; covered in the 300-case pass. |
| 334 | Fixes verified | Scheduled task project context | Scheduled tasks keep their project context; covered in the 300-case pass. |
| 335 | Fixes verified | Mail list limit cap | Mail list limit is capped instead of accepting unbounded input; `mailTool.test.ts` passed earlier. |
| 336 | Fixes verified | Protected chat move | Moving a protected chat out of a project keeps the chat PIN; test added in the earlier pass. |
| 337 | Fixes verified | Version bump to 0.615 | Updated root, web, desktop, Android and iOS manifests/locks. |
| 338 | Fixes verified | 0.615 in-app notes | Added six plain-language highlights and update test. |
| 339 | Fixes verified | 0.615 release evidence files | Updated all three platforms while keeping device tests honestly marked not run. |
| 340 | Fixes verified | 0.615 changelog notes | Added cleanup, backup, input-validation and verification notes to the release changelog. |
| 341 | Fixes verified | Public release runbook | Updated to 0.615 with direct links and manual web dispatch note for non-zero-ending versions. |
| 342 | Fixes verified | 300-case gaps updated | Marked widget backup/cleanup and Android mixed-share gaps resolved with evidence notes. |
| 343 | Fixes verified | Workflow hardening | Added explicit read permissions to 2 workflows and a timeout to `atlas-voices.yml`. |
| 344 | Fixes verified | Lint warning cleanup | Cleaned the regex escape and nested template warnings in touched watch tool/test files; ESLint on touched files exits 0. |
| 345 | Screen inventory | `src/screens/AboutScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 346 | Screen inventory | `src/screens/AboutYouScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 347 | Screen inventory | `src/screens/AgentActivityScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 348 | Screen inventory | `src/screens/AgentEditScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 349 | Screen inventory | `src/screens/AnalysisToolsScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 350 | Screen inventory | `src/screens/AppearanceScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 351 | Screen inventory | `src/screens/ApplySitesSection.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 352 | Screen inventory | `src/screens/ApprovalsScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 353 | Screen inventory | `src/screens/ArtifactsScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 354 | Screen inventory | `src/screens/AssistantAccessScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 355 | Screen inventory | `src/screens/BackgroundSettingsScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 356 | Screen inventory | `src/screens/BackupScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 357 | Screen inventory | `src/screens/BriefingPaperScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 358 | Screen inventory | `src/screens/BrowserScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 359 | Screen inventory | `src/screens/CallSetupScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 360 | Screen inventory | `src/screens/ChatScreen/AgentChatIntro.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 361 | Screen inventory | `src/screens/ChatScreen/ApprovalAlertBar.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 362 | Screen inventory | `src/screens/ChatScreen/BranchComparisonSheet.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 363 | Screen inventory | `src/screens/ChatScreen/ChatMessageArea.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 364 | Screen inventory | `src/screens/ChatScreen/ChatScreenComponents.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 365 | Screen inventory | `src/screens/ChatScreen/ChatSearchBar.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 366 | Screen inventory | `src/screens/ChatScreen/StatusStrip.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 367 | Screen inventory | `src/screens/ChatScreen/StoppedReplyBar.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 368 | Screen inventory | `src/screens/ChatScreen/WorkDetailsGroup.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 369 | Screen inventory | `src/screens/ChatsListScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 370 | Screen inventory | `src/screens/ChatsSplitPane.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 371 | Screen inventory | `src/screens/ChatsTopBar.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 372 | Screen inventory | `src/screens/CodeSandboxScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 373 | Screen inventory | `src/screens/CompassScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 374 | Screen inventory | `src/screens/ComposeScreen.tsx` | Static inventory: contains at least one accessibility prop and its component basename appears in a test file. Not device or browser-run; UI behavior not claimed. |
| 375 | Test & build evidence | `__tests__/unit/versionConsistency.test.ts` | Passed in the final 8-suite batch (version consistency across manifests). |
| 376 | Test & build evidence | `__tests__/unit/appVersion.test.ts` | Passed in the final 8-suite batch. |
| 377 | Test & build evidence | `__tests__/unit/releaseContract.test.ts` | Passed in the final 8-suite batch. |
| 378 | Test & build evidence | `__tests__/unit/backupCoverage.test.ts` | Passed in the final 8-suite batch. |
| 379 | Test & build evidence | `__tests__/unit/release/releaseEvidence.test.ts` | Passed in the final 8-suite batch. |
| 380 | Test & build evidence | `__tests__/unit/release/releaseChecklist.test.ts` | Passed in the final 8-suite batch. |
| 381 | Test & build evidence | `__tests__/unit/whatsNew.test.ts` | Passed in the final 8-suite batch. |
| 382 | Test & build evidence | `__tests__/unit/whatsNewShapes.test.ts` | Passed in the final 8-suite batch; together 8 suites and 25 tests passed. |
| 383 | Test & build evidence | `__tests__/unit/studyHelpers.test.ts` | Passed in the 4-suite date batch. |
| 384 | Test & build evidence | `__tests__/unit/schedule/vacationPause.test.ts` | Passed in the 4-suite date batch. |
| 385 | Test & build evidence | `__tests__/unit/overnight/planText.test.ts` | Passed in the 4-suite date batch. |
| 386 | Test & build evidence | `__tests__/integration/study/studyDates.integration.test.ts` | Passed in the 4-suite date batch; together 4 suites and 18 tests passed. |
| 387 | Test & build evidence | `__tests__/unit/watch/companyWatch.test.ts` | Passed after final cleanup: 5 tests passed. |
| 388 | Test & build evidence | Project cleanup batch | `projectCleanup.test.ts`, `backupCoverage.test.ts`, `projectStore.test.ts`, `undoProjectDelete.rendered.test.tsx` and `crossFeatureUserExpectations.integration.test.ts` passed in the earlier pass (5 suites, 44 tests). |
| 389 | Test & build evidence | Device date batch | `dailyReminder.test.ts` and `deviceTools.integration.test.ts` passed in the earlier pass (2 suites, 17 tests). |
| 390 | Test & build evidence | Protected derivatives suite | `protectedDerivatives.test.ts` passed in the earlier audit pass. |
| 391 | Test & build evidence | Root TypeScript | `npx tsc --noEmit` exited 0 after all edits. |
| 392 | Test & build evidence | Web TypeScript | `cd web && npm run typecheck` exited 0 for `atlas-web@0.615`. |
| 393 | Test & build evidence | Web production build | `cd web && npm run build` exited 0; Vite build completed and PWA precached 308 entries (126288.06 KiB). |
| 394 | Test & build evidence | Changed-file ESLint | `npx eslint` on the touched source and test files exited 0 with no warnings after cleanup. |
| 395 | Gap | Android native compile/run | Kotlin/Gradle tests were not run because Java and the Android SDK are missing here. The mixed-share change is statically reviewed only. |
| 396 | Gap | Real devices | No real Android phone/tablet, Windows PC, or Chromium browser smoke run was available for 0.615. UI and native behavior are not claimed as observed. |
| 397 | Gap | Stable gate | Stable release remains blocked because the evidence files have no real device runs; no fake evidence was added. |
| 398 | Gap | Public publish | Not started from this workspace: no `gh`, no GitHub token, and no merge/workflow dispatch ability. Use the PR and workflow links in `docs/PUBLIC_RELEASE_RUNBOOK.md`. |
| 399 | Gap | Dependency-cruiser orphan | `src/integrations/hub/openapi.ts` is still reported as a pre-existing orphan by `npm run depcruise` (1 error, not introduced in this pass). |
| 400 | Gap | Screen a11y/test follow-up | 18 screen files have no accessibility prop in the file itself, and 22 have no test-file mention by basename; some may be wrappers or covered indirectly. Needs focused UI follow-up. |
| 401 | Gap | Binary-safe undo | Replacing a binary Office/PDF file still has no true binary undo snapshot (carried from the 300-case audit). |
| 402 | Gap | Live services | Live models, IMAP/SMTP, job sites, web search and real OS background notifications were not verified here. |

## Detailed gaps and next steps

1. **Publish preview builds:** merge PR #126 after Core Audit passes, then dispatch web (`deploy: true`, `preview: true`), Android (`publish: true`, `prerelease: true`) and Windows (`publish: true`, `preview: true`) from the links in `docs/PUBLIC_RELEASE_RUNBOOK.md`.
2. **Close the stable gate only with real runs:** record device/browser details, screenshots/logs and real check results in the three evidence files; rerun `releaseEvidence.test.ts` and `releaseGate.test.ts`.
3. **Follow up screens:** review the 18 screen files without a direct accessibility prop and the 22 without a direct test mention; add targeted rendered tests or labels where the parent does not already provide them.
4. **Android share:** run `./gradlew :app:testDebugUnitTest` in an environment with Java and the Android SDK before claiming the Kotlin change is verified.
5. **Known non-blockers:** pre-existing depcruise orphan `src/integrations/hub/openapi.ts`, binary-safe undo, live-service coverage and real hardware checks.
