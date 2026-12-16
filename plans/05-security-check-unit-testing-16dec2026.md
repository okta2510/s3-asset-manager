# Implementation Plan: Security Check & Unit Testing

## Goal Description

Harden the S3 Asset Manager against common web/API security risks (SSRF, credential leakage in URL query logs, path traversal, and missing security headers) and establish an automated **Vitest** unit test suite covering core business logic, security validators, and S3 API routes.

---

## Part 1: Security Check & Hardening

### 1. SSRF Protection & Input Validation (`lib/s3-security.ts` `[NEW]`)
- **`validateEndpointUrl(endpoint: string)`**:
  - Allow only `https:` URLs (allow `http://localhost` / `http://127.0.0.1` only when `NODE_ENV !== "production"` for local MinIO development).
  - Block cloud metadata endpoints (`169.254.169.254`, `169.254.*`) and private/loopback IP ranges in production (`127.*`, `10.*`, `172.16.0.0/12`, `192.168.*`, `::1`, `fc00::/7`).
- **`validateObjectKey(key: string)`**:
  - Reject null bytes (`\0`) and path traversal segments (`..`).
- **`validateBucketName(name: string)`**:
  - Enforce S3 bucket naming rules server-side (3–63 chars, lowercase alphanumeric/hyphens/periods, no consecutive dots, not an IP address).

### 2. Move Credentials Out of URL Query Strings
- Currently `GET /api/s3/buckets`, `GET /api/s3/buckets/stats`, and `GET /api/s3/objects` accept `accessKeyId` and `secretAccessKey` in URL query parameters, which can be recorded in Vercel/proxy access logs and browser history.
- **[MODIFY]** `app/api/s3/buckets/route.ts`, `app/api/s3/buckets/stats/route.ts`, `app/api/s3/objects/route.ts`, `app/api/s3/presigned-url/route.ts`, `app/api/s3/test/route.ts`:
  - Read credentials from request headers (`x-s3-endpoint`, `x-s3-region`, `x-s3-access-key-id`, `x-s3-secret-access-key`) on `GET` routes (with optional query-param fallback for backwards compatibility during transition).
  - Validate `endpoint`, `bucket`, and `key` using `lib/s3-security.ts`.
- **[MODIFY]** `components/s3-manager.tsx`:
  - Send S3 credentials via HTTP headers instead of URL query strings for all `GET` API calls.

### 3. Security Headers & Dependency Audit
- **[MODIFY]** `next.config.mjs`:
  - Add HTTP security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`).
- Run `pnpm audit` to identify and review any vulnerable packages in `pnpm-lock.yaml`.

---

## Part 2: Unit Testing Setup & Test Suite

### 1. Vitest Setup
- Install `vitest` (`pnpm add -D vitest`).
- **[NEW]** `vitest.config.ts`: Configure `@/` path alias matching `tsconfig.json` and `node` test environment.
- **[MODIFY]** `package.json`: Add `"test": "vitest run"` and `"test:watch": "vitest"` scripts.

### 2. Unit Test Suites
- **[NEW]** `lib/__tests__/upload-rules.test.ts`:
  - Allowed file types (PDF, MP3, MP4, Images, TXT, MD, DOC/DOCX, XLS/XLSX, PPT/PPTX).
  - Folder marker handling (`key.endsWith("/")` and `application/x-directory`).
  - Rejected unsupported types (`.exe`, `.html`, `.sh`, `.zip`).
  - File size limit enforcement per file type and MIME type inference when `file.type` is empty.
- **[NEW]** `lib/__tests__/image-compression.test.ts`:
  - `isConvertibleImage` returns `true` for `.jpg`/`.jpeg`/`.png`/`.webp` and `false` for `.svg`, `.gif`, `.pdf`, `.md`.
  - `replaceExtensionWithWebp` handles uppercase/lowercase extensions, nested paths, and extensionless names.
- **[NEW]** `lib/__tests__/s3-security.test.ts`:
  - `validateEndpointUrl` (valid HTTPS endpoints vs blocked SSRF/metadata/private IPs and non-HTTP schemes).
  - `validateObjectKey` (normal keys vs `../` traversal and null bytes).
  - `validateBucketName` (valid vs invalid S3 bucket names).
- **[NEW]** `app/api/s3/__tests__/objects-route.test.ts`:
  - Mock `@aws-sdk/client-s3` to test `GET` (paginated vs `recursive=true&search=`), `POST` (validation + `ACL: "public-read"`), `DELETE` (file vs recursive folder), and `PUT` (file vs recursive folder rename/move).

---

## Verification Plan

### Automated Checks
- `pnpm test` — all Vitest unit tests pass.
- `pnpm audit` — review any high/critical vulnerabilities.
- `npx tsc --noEmit` — zero new TypeScript errors.
- `./node_modules/.bin/next build` — production build passes cleanly.

### Manual Verification
1. Open the app, connect with S3 credentials, and confirm bucket listing, bucket stats, object browsing, global search, upload, and delete all work with header-based credentials.
2. Verify in browser DevTools Network tab that `accessKeyId` and `secretAccessKey` no longer appear in `GET /api/s3/*` URL query strings.
