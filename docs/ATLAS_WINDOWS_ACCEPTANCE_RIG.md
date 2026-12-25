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
   - a real screenshot and log in the evidence folder;
   - the approval record for actions that change something, including a denied destructive action in W18;
   - the restart record for W38, and the receipt checks in W39 and W40.

3. Fill every SHA-256 hash and byte count from the real files. The helper refuses placeholder, missing, empty or synthetic evidence.

4. Check the receipt:

   `node scripts/windows-acceptance.cjs --check windows-acceptance.json --root . --commit <commit-sha>`

   The command exits 0 only when all 40 steps are complete, both monitors have different scale percentages, the times are plausible, every approval and restart record is present, and every screenshot PNG and log file exists, matches its size and hash, and looks like real evidence.

## What the check proves and what it does not

The check proves that the receipt is complete and that its files match their recorded hashes. It cannot prove that a person really ran the steps, that the screenshots show the right screen, or that the PC was a real Windows 11 machine. A person must review the screenshots and logs before the ledger marks F03 done.

The template and the validator never create a pass receipt. Do not commit a filled receipt unless the run really happened.
