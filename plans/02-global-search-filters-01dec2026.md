# Implementation Plan: Global Search & File Type Filters

## Goal Description

Add quick file type filter chips (`All`, `Images`, `Videos`, `Audio`, `Docs`, `Folders`) and an optional recursive **Global Search** across all subfolders in the active bucket. Currently, searching in `AssetTable` only filters the objects already loaded on the current page of the active folder (`currentPrefix`), and there is no way to filter by file category or find files nested inside subfolders without manually navigating through folders.

## User Review Required

> [!NOTE]
> **Recursive Scan Cap**: When **Search all subfolders** is enabled, `GET /api/s3/objects?recursive=true` scans objects in the bucket (up to a safe cap of 5,000 objects) so large buckets stay responsive. If the scan hits the cap, the response returns `isTruncated: true` so the UI can inform the user that results are from the first 5,000 objects scanned.

> [!IMPORTANT]
> **Public URL Requirement**: All files returned by recursive search must still have `previewUrl` and `imgUrl` set to the permanent public URL (`getPublicUrl(selectedBucket, obj.key)`), preserving the existing Copy URL and preview behavior.

## Proposed Changes

---

### Backend API Routes

#### [MODIFY] [route.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/app/api/s3/objects/route.ts)
- Extend `GET /api/s3/objects` to support optional query parameters:
  - `recursive`: `"true"` to search across all subfolders under `prefix` (or the entire bucket when `prefix` is empty).
  - `search`: case-insensitive substring to match against object keys.
- When `recursive === "true"`:
  - Omit `Delimiter: "/"` in `ListObjectsV2Command` so S3 returns nested keys.
  - Paginate using `ContinuationToken` up to a scan cap of 5,000 objects (`MAX_SEARCH_SCAN = 5000`).
  - Exclude 0-byte folder marker keys ending with `/`.
  - Filter matched keys case-insensitively by `search` (if provided).
  - Return `{ objects, isTruncated, prefix, keyCount }`.
- When `recursive` is not `"true"`, preserve the existing paginated `Delimiter: "/"` folder listing behavior unchanged.

---

### Frontend Components

#### [MODIFY] [asset-table.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/asset-table.tsx)
- **File Type Filter Chips**:
  - Add a `typeFilter` state (`"all" | "image" | "video" | "audio" | "docs" | "folder"`).
  - Render compact filter chips (`All`, `Images`, `Videos`, `Audio`, `Docs`, `Folders`) below the search bar (showing counts from the current dataset or quick active highlight).
  - Filter `filteredObjects` using the existing extension helpers (`isImageExtension`, `isVideoExtension`, `isAudioExtension`, `isPdfExtension`, `isTextExtension`, `isDocumentExtension`) and `obj.isFolder`.
- **Global Search Toggle ("Search all subfolders")**:
  - Add optional props `isGlobalSearch?: boolean`, `onGlobalSearchChange?: (enabled: boolean) => void`, `onGlobalSearch?: (query: string) => void`, and `isGlobalSearchTruncated?: boolean`.
  - Add a **"Search all subfolders"** toggle button/checkbox next to the search bar.
  - When enabled, trigger `onGlobalSearch(searchQuery)` (debounced and on `Enter`), bypass stripping `currentPrefix` or display the full relative key path for matched items in subfolders, and show a subtle indicator when results hit the 5,000-object scan cap.

#### [MODIFY] [s3-manager.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/s3-manager.tsx)
- Add `isGlobalSearch`, `globalSearchResults`, and `isGlobalSearchTruncated` state.
- Add `handleGlobalSearch(query: string)`:
  - Calls `GET /api/s3/objects?${buildCredentialParams()}&bucket=${selectedBucket}&prefix=${encodeURIComponent(currentPrefix)}&recursive=true&search=${encodeURIComponent(query)}`.
  - Enriches every returned file with `previewUrl` and `imgUrl` via `getPublicUrl(selectedBucket, obj.key)`.
- Reset global search mode/results when switching buckets (`handleBucketSelect`) or navigating folders (`handleNavigate`).
- Pass active global search state and handlers to `<AssetTable />`.

---

## Verification Plan

### Automated Tests
- Run `pnpm build` to verify Next.js compilation and route bundling.
- Run `npx tsc --noEmit` to ensure zero new TypeScript errors in `app/api/s3/objects/route.ts`, `components/asset-table.tsx`, and `components/s3-manager.tsx`.

### Manual Verification
1. **File Type Filter Chips**: Open a bucket containing mixed file types (images, audio/video, PDF/TXT/MD/Office docs, and folders). Click each chip (`Images`, `Videos`, `Audio`, `Docs`, `Folders`, `All`) and verify the table/grid filters accurately in both List and Grid views.
2. **Local vs. Global Search**:
   - With **Search all subfolders** off, verify search filters only the current folder's loaded items.
   - Turn **Search all subfolders** on and search for a file nested inside a subfolder; verify it appears with its nested path, supports preview, and **Copy URL** copies the permanent public URL (`https://nos.jkt-1.neo.id/...`).
3. **Reset Behavior**: Navigate into a folder or switch buckets and verify global search cleanly resets to normal folder browsing.
