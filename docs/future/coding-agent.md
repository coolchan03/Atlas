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

## Resume an unfinished project (done, first slice)

- The project screen has a Resume coding button. It reads the workspace files, the project's saved coding notes and every TODO or FIXME comment, opens a coding chat named "Resume: <project>", and types a brief into the message box for the person to read and send.
- The brief asks the model to say what looks unfinished, then do the next step, planning first when the rest of the job is big.
- Built: the Home screen offers "Resume coding: <project>" for the project of the newest coding chat (src/coding/resumeCodingProject.ts, lastCodingProject). It opens a coding chat with the brief typed in.
- Still to do: remember the last coding task and where it stopped when that chat has been deleted (the shortcut is found from existing chats, so it disappears with them), and resume overnight without the person pressing send.
