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

## Street Advisory
**Atlas replaces Street Advisory; knowledge moves one way, Street to Atlas, and Street itself is not changed.** In Atlas, a
subject's Teach AI screen has **Bring in Street Advisory**. It reads Street's files as Street keeps them: pick the Street
Advisory folder (or `StreetAdvisoryData` inside it), a ZIP of that folder, or the knowledge ZIP that Street's dashboard already
exports (`manifest.json` plus `records/`). It reads only the accepted capsules, lifecycle index, report feedback, evolution
ledger, `street-school.json`, the methodology file and the role guides, and skips models, runtimes, logs and backups
(`streetImport.ts`, `streetImportZip.ts`). What each part becomes:

- Accepted capsules: claims, never verified. Caution, time-sensitive and hypothesis marks go in the claim's note. Superseded and
  retired capsules arrive as superseded and rejected, kept for history only.
- Market data: claims with the source page and the date it was retrieved.
- Formulas, methodology steps, truth rules and role guides: playbook lessons.
- Practice problems: worked examples in the playbook, marked as made up. They never become claims.
- Report feedback: experience records. Questions Street's judge and manager approved: study questions.

Importing the same files twice, or a folder that holds two copies of the same capsule, adds nothing twice. The export from
Atlas to Street is still not supported: Street's capsule hashes and judge/manager approvals can only be made by Street, so Atlas exports stay `adapter-required` for Street.
