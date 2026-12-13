# Coding agent on a folder

Platform: Windows

Plugs in at: desktop/lib/shell.cjs, src/coding, the Coder agent

## Done
- Shell commands (`run_shell`) with a blocked-command list and a prompt before every call.
- A work folder (`src/coding/workFolder.ts`). Coding rules shows "Work folder" in the Windows app; the person picks it once and `run_shell` runs there unless the call names another folder.
- The plan-first rule for big jobs and the Coder as the only agent that writes code (already in the app).

## Still to do
- Read and write files in the work folder from the Coder without a shell command, with the folder as the boundary.
- A per-chat folder, so two coding chats can work in two projects.
- Run the project's tests after each edit and feed the failure back.
- Show a diff of every change and let the person undo it.
