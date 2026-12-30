# Atlas learning interchange format (atlas-learning-interchange/1.0)

One ZIP per export. Schema version `1.0`. All timestamps are ISO-8601 UTC.

```
manifest.json     counts, per-file size and SHA-256, scope, compatibility notes
checksums.json    path -> SHA-256 of every data file
agents.jsonl      one expert-agent profile per line
cycles/<cycleId>/report.json | findings.jsonl | reviews.jsonl
documents/index.json
documents/chunks.jsonl            only the chunks the exported findings cite
documents/originals/<sha256>.pdf  optional (off by default)
revisions.jsonl   every earlier version of a finding
tombstones.jsonl  deletions that must stay deleted
```

## Import rules
- Every path must be a safe relative path (no `..`, no absolute paths); sizes and SHA-256 of every file are checked first.
- A newer major schema version is refused with a clear message.
- Every record is validated; a bad package changes nothing.
- A finding's status is never trusted from the package: it is recomputed from its reviews, and a review counts only if its
  evidence hash matches the evidence as it arrives. A finding that changed after approval is not approved.
- Matching is by `recordId` and content hash, so importing the same package twice adds nothing.
- A finding that contradicts an existing one is kept and marked `conflicted`; neither is overwritten.
- Tombstones delete the matching local records and stop them returning on a later import.

## The earlier advisory app
**Atlas replaces the earlier advisory app; knowledge moves one way, the app to Atlas, and the app itself is not changed.** In Atlas, a
subject's Teach AI screen has **Bring in an earlier advisory app**. It reads the app's files as the app keeps them: pick the the app
Advisory folder (or `AdvisoryData` inside it), a ZIP of that folder, or the knowledge ZIP that the app's dashboard already
exports (`manifest.json` plus `records/`). It reads only the accepted capsules, lifecycle index, report feedback, evolution
ledger, `street-school.json`, the methodology file and the role guides, and skips models, runtimes, logs and backups
(`advisoryImport.ts`, `advisoryImportZip.ts`). What each part becomes:

- Accepted capsules: claims, never verified. Caution, time-sensitive and hypothesis marks go in the claim's note. Superseded and
  retired capsules arrive as superseded and rejected, kept for history only.
- Market data: claims with the source page and the date it was retrieved.
- Formulas, methodology steps, truth rules and role guides: playbook lessons.
- Practice problems: worked examples in the playbook, marked as made up. They never become claims.
- Report feedback: experience records. Questions the app's judge and manager approved: study questions.

Importing the same files twice, or a folder that holds two copies of the same capsule, adds nothing twice. The export from
Atlas to the app is still not supported: the app's capsule hashes and judge/manager approvals can only be made by the app, so Atlas exports stay `adapter-required` for the app.
