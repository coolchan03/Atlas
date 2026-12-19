# Document editing (Word, Excel, PowerPoint, PDF)

Platform: Both

Plugs in at: src/documents (edit tool), src/services/tools (registered in the Files group)

## Done

- Word (.docx): the `edit_document` tool takes exact `{old, new}` edits, applies them to the document's text, and saves a copy next to the original named `<name> (edited).docx`. The original is never touched.
- Every edit must match exactly once. If one does not, nothing is saved and the reply says which edit failed.
- A document too long to read in full is refused, so an edit never silently drops the end.
- The reply says fonts, pictures, headers and layout are not kept in the copy.

- Excel (.xlsx): the `edit_spreadsheet` tool sets named cells and fills whole rows of values (`rows`) on one worksheet, chosen by number (counted from 1) or by its name from the workbook, and saves `<name> (edited).xlsx`. Text, numbers and formulas (a value starting with =) are supported. Every other cell, style, width and chart is kept, because only that worksheet's XML is changed. The original is never touched.
- PowerPoint (.pptx): the `edit_presentation` tool replaces exact text on the slides and their speaker notes and saves `<name> (edited).pptx`. Each old text must appear in one place in the deck or its notes, inside one paragraph (it may span formatting runs). Layout and pictures are kept. Text missing from both slides and notes stops the edit and the reply says so.
- Word (.docx): exact text edits and new paragraphs (`add`) applied to the document XML, so fonts, pictures, tables and layout are kept.
- PDF: form fields are read and filled (`src/pdfForms`); text and notes are added with `src/pdfEdit`.

## Still to do

- Excel: add columns in bulk and refresh formula results without opening Excel
- PowerPoint: adding and reordering slides
- Preview the change before saving
