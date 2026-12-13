# Plan: next features (Android and Windows)

Sources read: the myclaw.ai pages for humanize-ai-text, frontend-design and git. The stock-analysis page returned no skill content.
Nothing below is built yet. Effort: S = a day or less, M = a few days, L = a week or more.

## 1. Open and change common document files (both platforms)
Today: Atlas READS .docx .pptx .xlsx .odt .ods .odp .epub .rtf and PDF as text, and WRITES new .docx, .pptx and PDF (PDF writer is ASCII only).
Missing: changing an existing file, writing spreadsheets, non-ASCII PDFs, old binary formats.

| Step | What | Both/Win/And | Effort |
|---|---|---|---|
| 1a | Edit a .docx in place: unzip, replace paragraph text in the XML, keep styles, rezip. Ask the model for edits as "find this paragraph, replace with this", never rewrite the whole file. | Both | M |
| 1b | Write and edit .xlsx and .csv: set cells, add rows, formulas as text, keep sheets. Same unzip, patch, rezip approach. | Both | M |
| 1c | Edit .pptx slide text and speaker notes in place. | Both | M |
| 1d | PDF: Unicode text (embed a font), merge, split, rotate, fill form fields, add notes. Real text editing of an existing PDF is not planned; the honest version is "regenerate from the text" or annotate. | Both | M |
| 1e | Old .doc .xls .ppt: Windows converts through LibreOffice when it is installed (`soffice --convert-to`). Android reads them as text only, or says it cannot. | Windows (Android read-only) | M |
| 1f | One "Open a file" flow that picks the right editor by extension and always saves a copy first (undo already exists). | Both | S |
Risk: every edit writes a new file, so keep the original and show a before and after of the changed paragraphs.

## 2. Skills and checkers
| Item | Plan | Both/Win/And | Effort |
|---|---|---|---|
| Humanize AI text | A pure pattern checker in TypeScript (em dashes, curly quotes, filler phrases, chatbot openers, forbidden words from docs/brand_tone_voice.md) that scores a draft and lists each hit, plus automatic fixes for the mechanical ones. Wire it as a tool for the Writer and a button in the document view. Framed as style cleanup. It is not a way to beat AI detectors and should not be sold as one. | Both | S |
| Frontend design | A skill for the Coder agent: ask for a design brief first (product, audience, constraints), pick one clear style direction, write HTML and CSS, preview in the sandbox, then revise. Android previews in the sandbox page; Windows can also open the file in the browser. | Both | S |
| Git | A playbook skill for the Coder agent. Windows: real git through the shell with the rules from the page (`--force-with-lease`, never force-push main, check before reset or rebase, conflict protocol). Add a shell guard that refuses a force push to main. Android has no git program, so the skill points at the GitHub tools (branches, commits, pull requests) instead. | Both (different tools) | S-M |
| Stock analysis | The page did not load. You said you would build the stock agent yourself, so Atlas only supplies the plumbing: fetch a quote or filing page, the calculator for valuation math, spreadsheet export of the working. Every figure carries its source and date. | Both | S |

## 3. Google Voice
- Google has no public API for Google Voice (the phone service), so there is no clean integration.
- Android: open the Google Voice app for a call or text with an intent when it is installed. Reading voicemail transcripts would need notification access and a phone to test on.
- Windows: the browser agent working in the person's own signed-in Google Voice page. Fragile, and it may break Google's terms, so it would be opt-in and clearly labelled.
- If "Google voice" meant Google's speech engines instead, say so; Atlas already has its own speech models.
- Effort M, device needed for the Android parts.

## Order
1. Humanize checker, frontend-design skill, git skill (all S, no device needed).
2. Document editing 1a, 1b, 1d, then 1c, 1f.
3. Stock plumbing, Windows git guard.
4. Google Voice Android intent, then the rest after a device check.
5. Old .doc .xls .ppt on Windows.
