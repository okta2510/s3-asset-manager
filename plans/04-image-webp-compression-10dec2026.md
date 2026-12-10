# Implementation Plan: Image Compress & Convert to WebP on Upload

## Goal Description

When uploading image files, provide a **Compress & convert images to WebP** checkbox (checked **by default**) in `UploadDialog`, using the browser's native `<canvas>` API (`image/webp`) with zero extra dependencies.

## User Review Required

> [!NOTE]
> **SVG & GIF Handling**: Vector images (`.svg`) and potentially animated images (`.gif`) are skipped during WebP conversion so they are not flattened or broken. Raster images (`.jpg`, `.jpeg`, `.png`, `.webp`) are compressed and converted to `.webp`.

## Proposed Changes

---

### Plan Documentation

#### [NEW] [04-image-webp-compression-10dec2026.md](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/plans/04-image-webp-compression-10dec2026.md)
- Save this implementation plan in the repository's `plans/` directory.

---

### Image Compression Utility

#### [NEW] [image-compression.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/lib/image-compression.ts)
- `isConvertibleImage(file: { name: string; type: string }): boolean` — returns `true` for `.jpg`, `.jpeg`, `.png`, `.webp` (and their MIME types).
- `replaceExtensionWithWebp(name: string): string` — replaces `.jpg`/`.jpeg`/`.png`/`.webp` with `.webp`.
- `compressAndConvertToWebp(file: File, options?: { quality?: number; maxDimension?: number }): Promise<File>` — decodes the image, scales it proportionally if it exceeds `maxDimension` (default `2560px`), renders to an offscreen `<canvas>`, exports as `image/webp` (default quality `0.82`), and returns a new `File` with the `.webp` extension.

---

### Upload Dialog UI

#### [MODIFY] [upload-dialog.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/upload-dialog.tsx)
- Add `convertToWebp` state initialized to `true`.
- When `selectedFiles` includes at least one convertible image, render a `<Checkbox />` checked by default:
  - **Label**: `Compress & convert images to WebP`
  - **Helper text**: `Reduces file size for faster loading (skips SVG & GIF)`
- In `handleSubmit`:
  - If `convertToWebp` is `true`, process convertible images with `compressAndConvertToWebp` before calling `onUpload`.
  - For single-file uploads, automatically update the `.jpg`/`.jpeg`/`.png` extension in `customKey` to `.webp` when `convertToWebp` is enabled.

---

## Verification Plan

### Automated Tests
- Run `pnpm build` and `npx tsc --noEmit` to confirm zero new TypeScript or build errors.

### Manual Verification
1. Open **Upload Files**, select a `.png` or `.jpg` image → verify the **Compress & convert images to WebP** checkbox is visible and checked by default.
2. Click **Upload** → verify the uploaded object in S3 has a `.webp` extension and smaller file size.
3. Repeat with the checkbox **unchecked** → verify the original `.png`/`.jpg` file is uploaded unchanged.
