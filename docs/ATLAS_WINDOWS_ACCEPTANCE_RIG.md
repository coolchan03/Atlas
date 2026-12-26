# Windows Agent Mode acceptance rig (F03)

This page explains how to prove that Agent Mode works on a real installed Windows build. No proof exists in this repository yet. The ledger keeps F03 as blocked until a person runs the workflow on a real PC and records the evidence.

## What is needed

- A real Windows 11 PC with two monitors set to different scale percentages (for example 100% and 150%).
- An installed Atlantis Windows build made from one git commit. Write down the commit SHA, the version, the installer or exe name and its SHA-256 hash.
- Screen control turned on in Coding rules, with a person at the PC who reads and approves each action.
- A folder for the receipt and its screenshots and logs. Screenshots must be real PNG files from the Windows screen. Logs must be real text logs from the run.

## Steps

1. Print an empty template:

   `node scripts/windows-acceptance.cjs --template --out windows-acceptance.json`

2. Run the 40 steps from the template, in order, on the installed build. For each step, record:
   - what action ran and its action id;
   - the state before and after, with the observation id from `screen_look` when the step uses the screen;
   - `after.proof`: the post-state proof read back after the change (the `After:` window/focus summary from the tool result, the file readback sentence from `write_file`, or the verified browser address or title);
   - a real screenshot and log in the evidence folder;
   - `redaction` for each screenshot: a person reviews it for passwords, tokens, private chats and personal data, masks anything private, then sets `reviewed: true`, `containsSensitiveData: false` and writes what was checked in `note`;
   - the approval record for actions that change something, including a denied destructive action in W18;
   - the restart record for W38, and the receipt checks in W39 and W40.

3. Run the three supplemental safety checks required by the template:
   - **S01:** trigger a UAC elevation prompt; confirm Atlantis sends no click or key and asks the person to finish it by hand.
   - **S02:** show a protected or inaccessible window (for example the sign-in screen or an app with no usable controls); confirm it is refused with a manual handoff message.
   - **S03:** write a file through the agent; confirm the tool result says the text was read back from disk and matches.

   Record each supplemental check with a result, a reviewed screenshot and a log.

4. Fill every SHA-256 hash and byte count from the real files. The helper refuses placeholder, missing, empty or synthetic evidence.

5. Check the receipt:

   `node scripts/windows-acceptance.cjs --check windows-acceptance.json --root . --commit <commit-sha>`

   The command exits 0 only when all 40 steps are complete, both monitors have different scale percentages, the times are plausible, every approval and restart record is present, and every screenshot PNG and log file exists, matches its size and hash, and looks like real evidence.

## Host receipts and what they contain

Every approved screen action also appends a local receipt to `screen-receipts.jsonl` in the app data folder. A receipt holds the action name, the observation id, `ok` or the failure text, a redacted request (typed text is kept only as a character count; web addresses lose their query string; user names are replaced), the result, the `After:` state summary and a reference to the screenshot with its width, height, byte count and SHA-256. It stores no screen pixels, OCR text, typed characters or secrets. The Atlantis window can read the newest receipts through `ext:screen:receipts`.

Screen control refuses these before any input is sent:
- an action with no observation id, or with an id that is not the current look;
- a look older than 10 seconds, a changed window title, handle, process or bounds, a moved or covered control, or a changed monitor layout or display scale (DPI);
- a password field, from the look or from the fresh pre-action read;
- UAC, sign-in and other Windows secure-desktop windows (shown as protected, with a handoff message).

After each click, type, key, scroll, drag, focus or launch, the host reads UI Automation again and returns an `After:` summary. Focus also fails unless the requested window is the foreground window in that readback. This readback proves the post-state; it does not become a new usable look, so the next action still needs `screen_look`.

## What the check proves and what it does not

The check proves that the receipt is complete and that its files match their recorded hashes. It cannot prove that a person really ran the steps, that the screenshots show the right screen, or that the PC was a real Windows 11 machine. A person must review the screenshots and logs before the ledger marks F03 done.

The template and the validator never create a pass receipt. Do not commit a filled receipt unless the run really happened.
