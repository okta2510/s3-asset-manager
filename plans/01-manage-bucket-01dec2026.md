# Implementation Plan: Bucket Management Feature

## Goal Description

Add a dedicated **Bucket Management** feature to the S3 Asset Manager so users can view, inspect, switch, create, and delete S3 buckets from one place. Currently, `app/api/s3/buckets/route.ts` already implements `GET`, `POST`, and `DELETE`, while the UI in `components/s3-manager.tsx` only exposes a bucket selector dropdown, a **New Bucket** dialog, and a **Refresh** button—there is no bucket management view, no delete/force-delete flow, and no way to inspect bucket stats.

## User Review Required

> [!IMPORTANT]
> **Force-Delete Bucket Option**: Standard S3 `DeleteBucketCommand` fails if a bucket contains any objects. The proposed `DELETE /api/s3/buckets` enhancement supports an optional `force: true` flag that recursively deletes all objects in the bucket before deleting the bucket itself. In the UI, deleting any bucket will require typing the exact bucket name to confirm, with **Force delete** as an explicit opt-in checkbox and destructive warning.

## Proposed Changes

---

### Backend API Routes

#### [MODIFY] [route.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/app/api/s3/buckets/route.ts)
- Import `ListObjectsV2Command` and `DeleteObjectsCommand` from `@aws-sdk/client-s3`.
- Update `DELETE /api/s3/buckets` to accept an optional `force?: boolean` parameter:
  - When `force === true`: paginate through `ListObjectsV2Command` for the bucket and batch-delete all objects in chunks of 1,000 via `DeleteObjectsCommand` before calling `DeleteBucketCommand`.
  - When `force` is false or omitted: call `DeleteBucketCommand` directly and return a clear error if the bucket is non-empty.

#### [NEW] [route.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/app/api/s3/buckets/stats/route.ts)
- Add `GET /api/s3/buckets/stats` accepting query params `endpoint`, `region`, `accessKeyId`, `secretAccessKey`, and `bucket`.
- Paginate through `ListObjectsV2Command` (capped at 10,000 objects for safety) and return `{ objectCount, totalSize, truncated }`.

---

### Frontend Components

#### [NEW] [manage-buckets-dialog.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/manage-buckets-dialog.tsx)
- Modal dialog opened via a **Manage Buckets** button in the Bucket Selection card.
- Features:
  - Search/filter input for bucket names.
  - Bucket list showing bucket name (with an `Active` badge for `selectedBucket`), formatted creation date, and actions:
    - **Select / Open**: switches to that bucket and closes the dialog.
    - **Stats**: fetches and displays object count and formatted total size on demand.
    - **Delete**: opens a confirmation step requiring the user to type the exact bucket name, with an optional **Force delete (empty all objects first)** checkbox and an error banner for API failures (e.g., non-empty bucket when force-delete is unchecked).

#### [MODIFY] [s3-manager.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/s3-manager.tsx)
- Add `handleDeleteBucket(bucketName: string, force?: boolean)`:
  - Calls `DELETE /api/s3/buckets`.
  - If the deleted bucket was `selectedBucket`, clears `selectedBucket`, resets `objects`, and updates saved credentials in `localStorage`.
  - Refreshes the bucket list via `fetchBuckets()`.
- Add `handleFetchBucketStats(bucketName: string)` calling `GET /api/s3/buckets/stats`.
- Render `<ManageBucketsDialog />` in the Bucket Selection card alongside `CreateBucketDialog` and `Refresh`.

---

## Verification Plan

### Automated Tests
- Run `pnpm build` to verify TypeScript compilation and the Next.js production build succeed with zero new errors.

### Manual Verification
1. Open **Manage Buckets** from the Bucket Selection card; verify all buckets and creation dates are listed and searchable.
2. Click **Stats** on a bucket and verify object count and total size load accurately.
3. Click **Select** on a different bucket and verify the main asset browser switches to it.
4. Create a test bucket, delete it while empty (succeeds), then create another test bucket with a file inside:
   - Attempt normal delete → verify a clear non-empty error is shown.
   - Check **Force delete** and confirm by typing the bucket name → verify objects and bucket are both removed and the bucket list updates.

---

## Next 5 Suggested Improvement Ideas

1. **Bulk Selection & Batch Actions**: Add checkboxes to `AssetTable` (list & grid view) to support bulk delete, bulk move to folder, and bulk copy public URLs.
2. **Drag-and-Drop Upload + Folder Upload**: Allow dragging files or entire local folders directly onto the asset table to upload into the current prefix, with per-file progress bars.
3. **Multi-Profile / Saved Connections**: Allow saving and switching between multiple S3 storage profiles (e.g., NEO Object Storage, AWS S3, MinIO, Cloudflare R2) in `localStorage` instead of a single credential set, and make the public URL base configurable per profile.
4. **Object Metadata & ACL / Visibility Inspector**: Add a detail drawer for any file showing `Content-Type`, `ETag`, `Cache-Control`, public vs. private ACL toggle, and temporary presigned URL generator (using the existing `/api/s3/presigned-url` route).
5. **Global Search & File Type Filters**: Add quick filter chips (Images, Videos, Audio, Docs) and an optional recursive search across subfolders within the current bucket.
