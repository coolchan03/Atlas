# Atlas security status (reviewed 2026-12-15)

This document replaces earlier security notes that described implemented features as missing. It records actual behavior and remaining limits.

## Implemented

- Android can optionally protect an individual chat or project using a PIN and Android Keystore backed encryption. This does not encrypt ordinary chats or the entire app database.
- Protected chat records are persisted as title-less placeholders with encrypted bodies. Project protection covers project settings, notes and document text/index under the documented constraints in the UI.
- Encrypted portable backup uses PBKDF2-HMAC-SHA256 and AES-GCM. It validates input and does not overwrite protected local records that are absent from the backup.
- Private temporary chats are omitted from saved chat state.

## Remaining security limits

- Ordinary saved chats and other app data are not encrypted at rest by this feature. The Security settings screen states this.
- Chat/project PIN protection depends on the Android native Keystore bridge. The same protection and unlock path is not implemented for iOS or desktop/web. Avoid claiming cross-platform protection.
- Portable backup's PBKDF2 KDF is not memory-hard. Keep the 12-character minimum and encourage a unique, strong backup password. Backups are separate from sync.
- Authenticated end-to-end automatic device sync is not implemented; automatic sync remains disabled. Do not treat nearby transfer as verified end-to-end encrypted sync.
- Native Android encryption migration, recovery and failure behavior still need physical-device integration checks. JS tests alone do not establish device assurance.

## Follow-up acceptance work

1. Add a cross-platform protected-storage provider or make protection UI and backup restore clearly Android-specific, including locked records restored on unsupported platforms.
2. Test Android encryption, migration, wrong PIN, tampering, key loss, process death, backup restore and device transfer on physical devices.
3. Decide whether ordinary local data should be encrypted by default; if so, specify key lifecycle, attachment handling, search/index handling, migration and recovery before implementation.
4. Design and independently test authenticated device pairing and end-to-end sync before enabling any automatic sync control.
5. Consider a memory-hard backup KDF once native support and portability requirements are chosen.

Do not represent the remaining work as an implemented security feature. Keep user-facing security statements aligned with the platform actually running.
