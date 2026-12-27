# Backup, restore and rollback

How Atlantis backs up and restores data (audit H15). Source of truth: `src/atlasTools/backup.ts`,
`backupKeys.ts`, `backupScopes.ts`, `backupRestoreTest.ts`, `projectBackupFiles.ts`, `automaticBackup.ts`,
`src/screens/BackupScreen.tsx`. Code paths are covered by unit tests; a device restore on a fresh install is still
a manual check.

## What a backup holds

- **Stores**: every key in `RESTORABLE_STORE_KEYS` (chats, projects, agents and lessons, About me, skills, goals,
  teams, study, practice, leads, jobs, settings, and more). A guard test fails if a new saved store is neither backed
  up nor listed with a reason in `NOT_BACKED_UP`.
- **Project documents**: in a password backup, the knowledge-base files and their searchable chunks are included
  (25 MB per file, 64 MB total). Plain exports leave documents out.
- **Plain JSON export** (no password): sanitized saved stores only. Private chats are removed, PIN-locked chats are
  omitted, and tokens, keys and passwords are stripped from values (`sanitizeBackupValue`). Files are not included.
- **Password backup**: encrypted on Android with a key derived from the password (portable, so it opens on a new
  phone); up to 120 MB written in slices. Without the Android native module the export stops with a clear message.
- **Kept out on purpose**: PIN-locked chats travel only as device-bound ciphertext plus a placeholder and need the
  PIN opened before they can move; protected projects travel only as a PIN-sealed portable blob; incognito chats,
  device-bound settings (tool approvals, shell policy, writable roots, work folder, model paths), credentials, the
  diagnostics consent and the support journal are never backed up. Writable roots are full folder paths on the old
  device, so a restore never grants write access on a new device. Artifacts (`atlas-artifacts`) are left out because drafts can
  be confidential; export one file at a time with the export action in the Artifacts library.
- **Selective backup** (password only): Preferences and home layout, Saved prompts and helpers, or Personal notes
  and lists. A selective file holds only the reviewed stores listed for that scope and refuses unrelated keys or
  project files.

## Steps to back up

1. Settings, then Backup & sync, then Export. Pick a password (at least 12 characters) for a full encrypted backup,
   or a plain export for settings and chats only. Choose a selective scope if you only want one group.
2. Save the file somewhere outside the phone. The backup reminder and automatic backup options use the same export.
3. For one project with its documents, use Export one project.

## Steps to restore on a fresh install

1. Install Atlantis, finish or skip first-run setup, then Settings, Backup & sync, Import. Pick the backup file and
   enter its password when it is encrypted.
2. Atlantis checks the archive before changing anything: size limit (50 MB plain, 170 MB encrypted), scope, item
   format and the project-file manifest. A damaged or mismatched archive changes nothing.
3. To test without restoring, use Check backup. It rebuilds the archive in memory (`testRestore`) and reports the
   parts that open and any project document problem. A passed check records a separate "last verified restore test"
   time, shown beside the last successful automatic backup. A failed automatic backup keeps the last success time
   and shows an actionable message (for example when the folder became read-only).
4. Custom agent portraits are device files and are not in a backup. After a restore the old path is ignored when the
   image cannot load, and the bundled agent art shows instead.
5. After restore, the app reloads the stores that changed. This device's model paths, hardware settings, tool
   approvals, writable roots and shell rules stay as they are (`keepThisDevice`).
6. PIN-locked chats that were saved as device-bound ciphertext only open on the phone that made the backup; open them
   with the PIN and back up again before moving phones.

## Rollback and recovery

- **Before a restore**: import keeps a copy of each store that the backup replaces (Sync conflicts / Backup, "Put
  this version back" / "Dismiss"). The version from the file is kept as the conflict copy, so a restore can be undone
  one store at a time.
- **Interrupted restore**: archives are validated before any store changes; project files are staged and checked
  before the knowledge-base index is updated. If the app is killed during a restore, import the same file again.
- **Backups are never overwritten by sync.** Nearby sync writes its own conflict copies (for example
  `Name (sync conflict)` and store copies) and leaves backup files alone.
- **If a device is lost**: restore the latest password backup on the new device. Conversations, projects, agents,
  skills, settings and project documents come back. Files outside project documents (chat attachments, recordings,
  artifacts) are not in a backup and need their own copies.

## Not verified here

- A real fresh-install restore on Android with the native encryption module, including a file over 50 MB and a
  device with PIN-locked chats and protected projects.
- A Windows desktop backup/restore run. Windows uses the same store logic; encrypted portable backups need the
  Android native module, as noted above.
