# Atlas modernization proposal: audit and scope

This is a sequencing assessment of the 28-part proposal in the December 2026 audit. The proposal is a multi-release product roadmap, not a safe single update. A wholesale rewrite would duplicate working systems and make the Windows attachment, model lifecycle, permissions, and data boundaries harder to verify.

## Include in the current audit update

- Keep the Windows file picker and document conversion path; code tracing confirms selected documents are parsed, stored in the app's virtual filesystem, appended to the user turn, and passed into text generation. The code does not yet expose clear per-file processing states or support drag-and-drop in chat, so those remain concrete gaps rather than evidence that all attachments are unavailable to the model.
- Run attached statement PDFs through the shared page reader even when some selectable text exists. Mixed PDFs may contain scanned pages; the former shortcut skipped page OCR. Platform OCR remains the first fallback, vision re-reading is conditional on a failed tie-out, and exact cents arithmetic remains authoritative.
- Keep the confirmed Windows and cross-platform corrections in the audit PR: pairing availability and matching, honest Windows model/backend descriptions, and hiding unsupported launcher widgets.
- Resolve Windows shell identity before the Android-first web shim in `currentTarget()`. Otherwise Windows-only navigation, integrations, and capability gates can behave like Android even though Electron is present.
- Keep permission enforcement, project boundaries, and incognito restrictions ahead of convenience features. These need targeted threat-boundary reviews and tests before broader capability exposure.

## Existing systems to refine instead of duplicate

- Tools, skills, agent profiles, specialist routing, keyword relevance, and a central tool registry already exist. The real gaps are discoverability, tool schemas reaching the model only when useful, per-chat visibility, and per-action approval. Build on these systems; do not create a second capability catalog.
- Projects already contain shared documents and instructions. The CEO/CFO/HR practice workspace, lead tracking, and project-wide business memory are a substantial extension of the current practice CRM, not a small screen adjustment.
- Incognito, permission switches, diagnostics, Easy Mode, search, conversation folders, long-run tasks, RAG, and context compaction already have implementations. Audit their boundaries and complete missing behavior instead of shipping parallel versions.
- File editing currently preserves the original and creates an edited copy. Keep that protection until a review-and-replace flow can show a diff and receive explicit approval.

## Separate design and architecture work

- **Windows desktop layout and navigation:** modernization is authorized and is proceeding in incremental slices. The current shell already has a desktop sidebar, resizable divider, chat tabs, keyboard shortcuts, and command palette; the native menu bar is the first refinement. A broader visual redesign and changes to information architecture still need their own implementation phases. Keep phone, tablet, and foldable layouts responsive rather than copying the desktop shell onto them.
- **Unified project workspaces, artifacts, widgets, action history, and persistent memory:** these cross stores, schemas, chat rendering, permissions, migration, and platform behavior. Design shared contracts and migrations first, then ship incremental slices.
- **Sensitive action previews and file diffs:** build on the existing tool permission checks. A robust approval queue needs to bind approval to the exact operation and target, handle cancellation/retry, and preserve a reviewable result.
- **Inference/RAM optimization:** do this per engine and device family using measured load, memory, and generation data. Cache reuse and quantization are backend-specific; applying generic settings can make model startup less reliable.
- **Code sandboxing:** a trustworthy sandbox requires an actual OS/process isolation boundary. A JavaScript wrapper around the current shell is not sufficient; treat this as a separate security project.
- **Themes, multimodal cost reduction, and searchable commands:** reasonable incremental work after the critical correctness/security items, with visual or device checks appropriate to each change.

## Reconcile with prior requests

The proposal says not to add an agent simulation mode. The earlier request for an agentic mode that shows real computer actions is compatible only if it means a permission-gated, observable execution mode; simulated clicks or a duplicate task runner should not be built. Windows UI redesign remains deferred pending discussion. Game-specific screens and narrow tools should stay discoverable on demand where they are useful, rather than being deleted before capability and permission behavior is consolidated.

## Recommended order

1. Finish correctness fixes from the audit and verify Windows/Android CI.
2. Close security gaps in incognito, project isolation, and action-level permissions.
3. Improve chat attachment status, retry, large-document retrieval, and a Windows end-to-end unique-sentence test.
4. Design and implement business/practice projects and chat-visible specialist workspaces.
5. Review the desktop information architecture with the user, then plan layout work.
6. Build shared artifacts, action history, widgets, and optimization work in separately reviewable releases.

“Full app audit” here means static review of the repository and targeted automated checks. Device-specific model behavior, physical OCR accuracy, Windows visual workflows, and every supported file format still need CI or hardware validation; the audit does not claim those have all been physically exercised.
