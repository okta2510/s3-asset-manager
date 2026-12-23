import type { S3Profile } from "./types";

export const PROFILE_EXPORT_VERSION = 1;
export const MAX_PROFILE_IMPORT_BYTES = 1024 * 1024;

interface ProfileExportFile {
  version: number;
  exportedAt: string;
  profiles: S3Profile[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function generateProfileId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `profile-${globalThis.crypto.randomUUID()}`;
  }
  return `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function readRequiredString(
  record: Record<string, unknown>,
  field: string,
  index: number
): string {
  const value = record[field];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(
      `Profile ${index + 1} is missing a valid "${field}" field.`
    );
  }
  return value.trim();
}

function readOptionalString(
  record: Record<string, unknown>,
  field: string,
  index: number
): string | undefined {
  const value = record[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new Error(
      `Profile ${index + 1} has an invalid "${field}" field.`
    );
  }
  const trimmed = value.trim();
  return trimmed || undefined;
}

function readOptionalBoolean(
  record: Record<string, unknown>,
  field: string,
  index: number
): boolean | undefined {
  const value = record[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") {
    throw new Error(
      `Profile ${index + 1} has an invalid "${field}" field.`
    );
  }
  return value;
}

function parseProfile(value: unknown, index: number): S3Profile {
  if (!isRecord(value)) {
    throw new Error(`Profile ${index + 1} is invalid.`);
  }

  const id = readOptionalString(value, "id", index) || generateProfileId();
  const name = readRequiredString(value, "name", index);
  const endpoint = readRequiredString(value, "endpoint", index);
  const region = readRequiredString(value, "region", index);
  const accessKeyId = readRequiredString(value, "accessKeyId", index);
  const secretAccessKey = readRequiredString(value, "secretAccessKey", index);
  const bucket = readOptionalString(value, "bucket", index);
  const publicUrlBase = readOptionalString(value, "publicUrlBase", index);
  const publicUrlIncludeBucket = readOptionalBoolean(
    value,
    "publicUrlIncludeBucket",
    index
  );

  const profile: S3Profile = {
    id,
    name,
    endpoint,
    region,
    accessKeyId,
    secretAccessKey,
  };

  if (bucket !== undefined) profile.bucket = bucket;
  if (publicUrlBase !== undefined) profile.publicUrlBase = publicUrlBase;
  if (publicUrlIncludeBucket !== undefined) {
    profile.publicUrlIncludeBucket = publicUrlIncludeBucket;
  }

  return profile;
}

function toPortableProfile(profile: S3Profile): S3Profile {
  const portable: S3Profile = {
    id: profile.id,
    name: profile.name,
    endpoint: profile.endpoint,
    region: profile.region,
    accessKeyId: profile.accessKeyId,
    secretAccessKey: profile.secretAccessKey,
  };

  if (profile.bucket !== undefined) portable.bucket = profile.bucket;
  if (profile.publicUrlBase !== undefined) {
    portable.publicUrlBase = profile.publicUrlBase;
  }
  if (profile.publicUrlIncludeBucket !== undefined) {
    portable.publicUrlIncludeBucket = profile.publicUrlIncludeBucket;
  }

  return portable;
}

export function serializeProfileExport(
  profiles: S3Profile[],
  now: Date = new Date()
): string {
  const payload: ProfileExportFile = {
    version: PROFILE_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    profiles: profiles.map(toPortableProfile),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseProfileExport(raw: string): S3Profile[] {
  if (new TextEncoder().encode(raw).byteLength > MAX_PROFILE_IMPORT_BYTES) {
    throw new Error("Import file is too large (maximum 1 MB).");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Import file is not valid JSON.");
  }

  if (!isRecord(parsed)) {
    throw new Error("Import file must contain a JSON object.");
  }

  if (parsed.version !== PROFILE_EXPORT_VERSION) {
    throw new Error("Unsupported profile export version.");
  }

  if (!Array.isArray(parsed.profiles)) {
    throw new Error('Import file must contain a "profiles" array.');
  }

  if (parsed.profiles.length === 0) {
    throw new Error("The export file does not contain any profiles.");
  }

  const profiles = parsed.profiles.map((entry, index) =>
    parseProfile(entry, index)
  );

  const seenIds = new Set<string>();
  profiles.forEach((profile, index) => {
    if (seenIds.has(profile.id)) {
      throw new Error(`Duplicate profile ID at index ${index + 1}.`);
    }
    seenIds.add(profile.id);
  });

  return profiles;
}

export function mergeProfiles(
  existing: S3Profile[],
  imported: S3Profile[]
): S3Profile[] {
  const merged = [...existing];
  for (const importedProfile of imported) {
    const index = merged.findIndex(
      (profile) => profile.id === importedProfile.id
    );
    if (index >= 0) {
      merged[index] = importedProfile;
    } else {
      merged.push(importedProfile);
    }
  }
  return merged;
}
