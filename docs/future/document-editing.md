# Document editing (Word, Excel, PowerPoint, PDF)

Platform: Both

Plugs in at: src/documents (edit tool), src/services/tools (registered in the Files group)

## Done

- Word (.docx): the `edit_document` tool takes exact `{old, new}` edits, applies them to the document's text, and saves a copy next to the original named `<name> (edited).docx`. The original is never touched.
- Every edit must match exactly once. If one does not, nothing is saved and the reply says which edit failed.
- A document too long to read in full is refused, so an edit never silently drops the end.
- The reply says fonts, pictures, headers and layout are not kept in the copy.

- Excel (.xlsx): the `edit_spreadsheet` tool sets named cells on one worksheet (counted from 1) and saves `<name> (edited).xlsx`. Text, numbers and formulas (a value starting with =) are supported. Every other cell, style, width and chart is kept, because only that worksheet's XML is changed. The original is never touched.

## Still to do

- Excel: pick a worksheet by name (today it is by number), add rows and columns in bulk, and refresh formula results without opening Excel
- PowerPoint: edit slide text in a copy
- PDF: fill form fields and add text, since the text of a PDF cannot be edited in place
- Keep layout and pictures when editing Word, which needs editing the document XML instead of rebuilding it
- Preview the change before saving
