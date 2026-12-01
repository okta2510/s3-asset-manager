# Implementation Plan: Markdown (`.md`) File Creator, Editor & Live Preview

## Goal Description

Allow users to create new `.md` files and edit existing `.md` files directly inside the S3 Asset Manager with a full-featured Markdown editor (formatting toolbar + Split/Write/Preview modes) and live GFM preview, as well as rendering `.md` file previews cleanly instead of raw text inside an `<iframe>`.

## User Review Required

> [!IMPORTANT]
> **New Dependencies**: Installs `react-markdown` and `remark-gfm` (`pnpm add react-markdown remark-gfm`) for safe, XSS-free GitHub Flavored Markdown rendering (headings, tables, task lists, code blocks, blockquotes, links, and images).

## Proposed Changes

---

### Dependencies

- Run `pnpm add react-markdown remark-gfm`.

---

### Frontend Components

#### [NEW] [markdown-preview.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/markdown-preview.tsx)
- Client component wrapping `ReactMarkdown` + `remarkGfm` with clean Tailwind styling for headings (`h1`–`h4`), paragraphs, lists, task checkboxes, tables, inline/block code, blockquotes, horizontal rules, external links (`target="_blank" rel="noreferrer"`), and responsive images.

#### [NEW] [markdown-editor-dialog.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/markdown-editor-dialog.tsx)
- Modal dialog (`sm:max-w-5xl`) supporting both `"create"` and `"edit"` modes:
  - **File Name input**: Shows `currentPrefix` in create mode and auto-appends `.md` if omitted; read-only in edit mode.
  - **Formatting Toolbar**: Quick-insert buttons for `H1`, `H2`, `Bold`, `Italic`, `Code`, `Code Block`, `List`, `Numbered List`, `Checklist`, `Quote`, `Link`, `Image`, `Table`, and `Divider` at the textarea cursor/selection.
  - **View Mode Switcher**: `Split` (default side-by-side editor + live `<MarkdownPreview />`), `Write`, and `Preview`.
  - **Footer**: Word/character count, error banner, Cancel, and **Save to S3**.

#### [MODIFY] [s3-manager.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/s3-manager.tsx)
- Add a **New Markdown** button (`FilePlus2` icon) next to **New Folder** in the Assets card header.
- Add `handleSaveMarkdown(key, content)` (uploads `File` with `type: "text/markdown"` via `handleUpload`) and `handleEditMarkdown(key)` (fetches existing `.md` content and opens `MarkdownEditorDialog` in edit mode).
- Render `<MarkdownEditorDialog />` and pass `onEditMarkdown={handleEditMarkdown}` to `<AssetTable />`.

#### [MODIFY] [asset-table.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/asset-table.tsx)
- Upgrade `.md` file preview in the preview modal to fetch the file content and render with `<MarkdownPreview />` (falling back to `<iframe>` if fetch fails, e.g. CORS).
- Add an **Edit Markdown** button in the preview modal footer when `onEditMarkdown` is provided.

---

## Verification Plan

### Automated Tests
- Run `pnpm build` and `npx tsc --noEmit` to verify zero new TypeScript or build errors.

### Manual Verification
1. Click **New Markdown**, enter a filename (e.g. `notes` → saved as `notes.md`), test toolbar formatting buttons and Split/Write/Preview modes, and click **Save to S3**.
2. Verify `notes.md` appears in the asset list with a permanent public URL.
3. Click **Preview** on `notes.md` and verify formatted Markdown renders cleanly.
4. Click **Edit Markdown** from the preview modal, modify content, save, and verify the updated content is persisted in S3.
