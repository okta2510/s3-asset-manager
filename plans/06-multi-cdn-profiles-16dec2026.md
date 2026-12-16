# Implementation Plan: Multi-CDN Saved Profiles

## Goal Description

Allow users to save 2 or more S3/CDN profiles (e.g., NEO Object Storage, Cloudflare R2, AWS S3, MinIO, or custom CDN domains) in `localStorage` and switch between them in 1 click, with each profile maintaining its own credentials, last selected bucket, and configurable Public / CDN Base URL.

## User Review Required

> [!IMPORTANT]
> **Auto-Migration & Public URL per Profile**:
> - Existing credentials stored under `s3-credentials` are automatically migrated into the first saved profile on load so existing users stay connected.
> - Each profile supports an optional **Public / CDN Base URL** and an **Include bucket name in URL** toggle (default `true` for path-style URLs like `https://nos.jkt-1.neo.id/{bucket}/{key}`, or `false` for bucket-bound custom CDN domains like `https://cdn.example.com/{key}`). `previewUrl` and `imgUrl` always remain permanent public URLs.

## Proposed Changes

---

### Plan & Types & Storage Layer

#### [NEW] [06-multi-cdn-profiles-16dec2026.md](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/plans/06-multi-cdn-profiles-16dec2026.md)
- Save this implementation plan in `plans/`.

#### [MODIFY] [types.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/lib/types.ts)
- Add `S3Profile extends S3Credentials` with `id`, `name`, `publicUrlBase`, and `publicUrlIncludeBucket`.

#### [MODIFY] [s3-storage.ts](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/lib/s3-storage.ts)
- Add multi-profile CRUD helpers (`getProfiles`, `getActiveProfile`, `setActiveProfileId`, `saveProfile`, `deleteProfile`) with auto-migration from legacy `s3-credentials`, plus `buildPublicUrl(profile, bucket, key)`.

---

### UI Components

#### [MODIFY] [credentials-form.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/credentials-form.tsx)
- Add **Profile Name**, optional **Public / CDN Base URL**, **Include bucket name in public URL** checkbox, live public URL preview, and support both `create` and `edit` profile modes.

#### [NEW] [profile-switcher.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/profile-switcher.tsx)
- Header dropdown listing all saved CDN profiles for 1-click switching, **+ Add New Profile**, and a **Manage Profiles** dialog for editing or deleting profiles.

#### [MODIFY] [s3-manager.tsx](file:///Users/oktaviardi/Okta/v0/s3-asset-manager/components/s3-manager.tsx)
- Wire `profiles` and `activeProfile`, switch `getPublicUrl()` to `buildPublicUrl()`, reset bucket/object/search state on profile switch, and show saved profile cards on disconnect for 1-click reconnect.

---

## Verification Plan

### Automated Tests
- Create `lib/__tests__/s3-storage.test.ts` testing `buildPublicUrl`, legacy migration, and profile CRUD.
- Run `./node_modules/.bin/vitest run`, `./node_modules/.bin/tsc --noEmit`, and `./node_modules/.bin/next build`.
