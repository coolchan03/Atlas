# Coding agent on a folder

Platform: Windows

Plugs in at: desktop/lib/shell.cjs, src/coding, the Coder agent

## Done
- Shell commands (`run_shell`) with a blocked-command list and a prompt before every call.
- A work folder (`src/coding/workFolder.ts`). Coding rules shows "Work folder" in the Windows app; the person picks it once and `run_shell` runs there unless the call names another folder.
- The plan-first rule for big jobs and the Coder as the only agent that writes code (already in the app).

- File tools in a coding chat (`read_file`, `write_file`, `list_files`) treat a relative path as inside the work folder. Other chats are untouched. The desktop shell opens that folder (and only it, not the folder around it) to the file layer, and again after a restart. Tests: `__tests__/unit/coding/workFolderPaths.test.ts`, `desktop/test/workfolder-test.cjs`.

## Still to do
- Stop the Coder from writing outside the folder when the model gives an absolute path.
- A per-chat folder, so two coding chats can work in two projects.
- Run the project's tests after each edit and feed the failure back.
- Show a diff of every change and let the person undo it.
