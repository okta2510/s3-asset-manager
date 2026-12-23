# Implementation Plan: Document File Creator (`.json`, `.txt`, `.md`, `.csv`)

## Goal Description

Allow users to create new document files in `.md`, `.json`, `.txt`, and `.csv` formats directly inside the S3 Asset Manager, saved to the currently active bucket and folder prefix. The creation dialog provides a file name input, a file type selector, and a type-aware editor with copy-paste support:

- **Markdown (`.md`)**: formatting toolbar + Split / Write / Preview modes with live GFM preview.
- **JSON (`.json`)**: monospace editor with validation and pretty-print (format) actions plus inline error feedback.
- **CSV (`.csv`)**: monospace editor with parsed table preview.
- **TXT (`.txt`)**: plain monospace editor with word/character count.

All editors support native paste, an explicit **Paste from Clipboard** action, and **Copy Content**. This replaces the existing **New Markdown** entry point with a unified **New Document** flow while preserving Markdown editing.

## User Review Required

> [!IMPORTANT]
> **Upload validation must be extended**: `lib/upload-rules.ts` currently rejects `.json` and `.csv`. Both must be added with their MIME mappings before the API will accept the new file types.

## Proposed Changes

---

### Plan Document

#### [NEW] [07-document-creator-23dec2026.md](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/plans/07-document-creator-23dec2026.md)
- Save this implementation plan in `plans/`.

---

### Document Helpers

#### [NEW] [document-files.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/lib/document-files.ts)
- Define supported document types and metadata: extension, label, and default MIME type:
  - `.md` → `text/markdown`
  - `.json` → `application/json`
  - `.txt` → `text/plain`
  - `.csv` → `text/csv`
- Add `normalizeDocumentFileName(name, type)`:
  - Trim input, strip leading `/`.
  - Reject empty file names.
  - Replace an existing supported extension or append the selected extension, preventing duplicate extensions (e.g. `notes.md` with JSON selected → `notes.json`).
- Add JSON helpers: `formatJson(content)` (pretty-print 2 spaces) and validation returning a readable position-aware error message.
- Add a CSV parser supporting quoted fields, commas inside quotes, escaped quotes, and embedded newlines, used for preview rendering.

#### [NEW] [document-files.test.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/lib/__tests__/document-files.test.ts)
- Test file-name normalization, JSON validation/formatting, and CSV parsing including quoted fields and embedded commas/newlines.

---

### Upload Rules

#### [MODIFY] [upload-rules.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/lib/upload-rules.ts)
- Add rules:
  - `.json` — MIME `application/json`, `text/json`, `text/plain`; max size 10MB; default `application/json`.
  - `.csv` — MIME `text/csv`, `application/csv`, `text/plain`, `application/vnd.ms-excel`; max size 10MB; default `text/csv`.
- Extend `getMimeType()` to return the correct MIME for `.json` and `.csv`.
- Update the unsupported-type error message to include JSON and CSV.

#### [MODIFY] [upload-rules.test.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/lib/__tests__/upload-rules.test.ts)
- Add validation cases for `.json` and `.csv` files and their MIME types.

---

### Document Editor Dialog

#### [NEW] [document-editor-dialog.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/document-editor-dialog.tsx)
- Generalize the existing `MarkdownEditorDialog` into a type-aware `DocumentEditorDialog` with `"create"` and `"edit"` modes:
  - **File Name input**: shows `currentPrefix` as a read-only prefix in create mode; read-only in edit mode.
  - **File Type selector**: `MD`, `JSON`, `TXT`, `CSV` tabs or select; changing type updates the resulting extension. Edit mode keeps `.md`.
  - **Markdown editor**: reuse existing formatting toolbar and Split / Write / Preview layout with `<MarkdownPreview />`.
  - **JSON editor**: monospace textarea plus **Format** and **Validate** buttons with inline valid/error status.
  - **CSV editor**: monospace textarea plus parsed table preview pane.
  - **TXT editor**: plain monospace textarea with word/character count.
  - **Clipboard actions**: native paste works in all textareas; add **Paste from Clipboard** and **Copy Content** buttons with graceful error feedback if clipboard access is denied.
  - **Footer**: counts, error message, Cancel, and **Save to S3** using the extension/MIME of the selected type.
- Remove or stop using `components/markdown-editor-dialog.tsx` once replaced, keeping `components/markdown-preview.tsx` unchanged.

---

### S3 Manager Integration

#### [MODIFY] [s3-manager.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/s3-manager.tsx)
- Replace the **New Markdown** toolbar button with **New Document**, opening `DocumentEditorDialog` in create mode.
- Rename `markdownEditor` state to `documentEditor` and support the selected document type.
- Replace `handleSaveMarkdown` with `handleSaveDocument(key, content, mimeType)` that creates a `File` with the appropriate MIME type and calls the existing `handleUpload([{ file, key }])` so the object list refreshes automatically.
- Keep `handleEditMarkdown` working by opening the dialog in edit mode with type fixed to `.md`.

---

## Verification Plan

### Automated Tests
- Run `pnpm test` to verify document helper tests and upload-rule tests pass.
- Run `npx tsc --noEmit` — only pre-existing errors in `components/ui/calendar.tsx` and `tailwind.config.ts` should remain.
- Run `pnpm build` to verify the production build succeeds.

### Manual Verification
1. Click **New Document**, enter a file name, choose each type (`MD`, `JSON`, `TXT`, `CSV`), and confirm the extension updates correctly.
2. For each type, paste content (Ctrl/Cmd+V or **Paste from Clipboard**), click **Copy Content**, and save to the current S3 folder.
3. Confirm each created file appears in the asset table with the correct name, size, and permanent public URL.
4. Verify JSON formatting/validation errors, CSV table preview, and Markdown split preview behave correctly.
5. Open an existing `.md` file, click **Edit Markdown**, modify, save, and confirm content updates in S3.
