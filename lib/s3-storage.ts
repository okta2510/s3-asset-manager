import type { S3Credentials, S3Profile } from "./types";
import { mergeProfiles } from "./profile-transfer";

/** Local storage key for legacy single S3 credentials */
const STORAGE_KEY = "s3-credentials";
/** Local storage key for saved multi-CDN profiles */
const PROFILES_STORAGE_KEY = "s3-profiles";
/** Local storage key for currently active profile ID */
const ACTIVE_PROFILE_KEY = "s3-active-profile-id";

function deriveLegacyProfileName(endpoint: string): string {
  try {
    return new URL(endpoint).hostname || "Default CDN";
  } catch {
    return "Default CDN";
  }
}

/**
 * Builds the permanent public URL for an S3 object based on the active CDN profile.
 */
export function buildPublicUrl(
  profile: Pick<
    S3Profile,
    "endpoint" | "publicUrlBase" | "publicUrlIncludeBucket"
  > | null,
  bucket: string,
  key: string
): string {
  const base = (
    profile?.publicUrlBase?.trim() ||
    profile?.endpoint?.trim() ||
    "https://nos.jkt-1.neo.id"
  ).replace(/\/+$/, "");
  const encodedKey = encodeURIComponent(key);

  if (profile?.publicUrlIncludeBucket === false || !bucket) {
    return `${base}/${encodedKey}`;
  }
  return `${base}/${bucket}/${encodedKey}`;
}

/**
 * Retrieves all saved S3/CDN profiles from localStorage.
 * Automatically migrates legacy `s3-credentials` into the first profile if needed.
 */
export function getProfiles(): S3Profile[] {
  if (typeof window === "undefined") return [];

  const rawProfiles = localStorage.getItem(PROFILES_STORAGE_KEY);
  if (rawProfiles) {
    try {
      const parsed = JSON.parse(rawProfiles);
      if (Array.isArray(parsed)) {
        return parsed as S3Profile[];
      }
    } catch {
      return [];
    }
  }

  // Migrate legacy single credentials if present
  const legacyRaw = localStorage.getItem(STORAGE_KEY);
  if (legacyRaw) {
    try {
      const legacy = JSON.parse(legacyRaw) as S3Credentials;
      if (legacy && legacy.endpoint && legacy.accessKeyId) {
        const migrated: S3Profile = {
          ...legacy,
          id: "profile-legacy",
          name: deriveLegacyProfileName(legacy.endpoint),
          publicUrlBase: legacy.endpoint,
          publicUrlIncludeBucket: true,
        };
        localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify([migrated]));
        localStorage.setItem(ACTIVE_PROFILE_KEY, migrated.id);
        return [migrated];
      }
    } catch {
      return [];
    }
  }

  return [];
}

/**
 * Gets the active profile ID from localStorage.
 */
export function getActiveProfileId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACTIVE_PROFILE_KEY);
}

/**
 * Sets or clears the active profile ID in localStorage.
 */
export function setActiveProfileId(id: string | null): void {
  if (typeof window === "undefined") return;
  if (id) {
    localStorage.setItem(ACTIVE_PROFILE_KEY, id);
    const profiles = getProfiles();
    const match = profiles.find((p) => p.id === id);
    if (match) {
      saveCredentials(match);
    }
  } else {
    localStorage.removeItem(ACTIVE_PROFILE_KEY);
  }
}

/**
 * Retrieves the currently active S3Profile, or null if none is active.
 */
export function getActiveProfile(): S3Profile | null {
  const profiles = getProfiles();
  if (profiles.length === 0) return null;
  const activeId = getActiveProfileId();
  if (!activeId) return null;
  return profiles.find((p) => p.id === activeId) || null;
}

/**
 * Creates or updates a saved S3/CDN profile and returns the updated list.
 */
export function saveProfile(profile: S3Profile): S3Profile[] {
  const profiles = getProfiles();
  const idx = profiles.findIndex((p) => p.id === profile.id);
  const nextProfiles =
    idx >= 0
      ? profiles.map((p, i) => (i === idx ? profile : p))
      : [...profiles, profile];

  if (typeof window !== "undefined") {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(nextProfiles));
    if (getActiveProfileId() === profile.id) {
      saveCredentials(profile);
    }
  }

  return nextProfiles;
}

/**
 * Merges imported profiles by ID, persists them, and keeps the active profile in sync.
 */
export function importProfiles(importedProfiles: S3Profile[]): S3Profile[] {
  const profiles = getProfiles();
  const nextProfiles = mergeProfiles(profiles, importedProfiles);

  if (typeof window !== "undefined") {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(nextProfiles));

    const activeId = getActiveProfileId();
    const activeProfile = activeId
      ? nextProfiles.find((p) => p.id === activeId) || null
      : null;

    if (activeProfile) {
      saveCredentials(activeProfile);
    } else if (importedProfiles.length > 0) {
      const selected = nextProfiles.find(
        (p) => p.id === importedProfiles[0].id
      );
      if (selected) {
        localStorage.setItem(ACTIVE_PROFILE_KEY, selected.id);
        saveCredentials(selected);
      }
    }
  }

  return nextProfiles;
}

/**
 * Deletes a saved S3/CDN profile by ID and returns the remaining profiles.
 */
export function deleteProfile(id: string): S3Profile[] {
  const profiles = getProfiles();
  const nextProfiles = profiles.filter((p) => p.id !== id);

  if (typeof window !== "undefined") {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(nextProfiles));
    if (getActiveProfileId() === id) {
      localStorage.removeItem(ACTIVE_PROFILE_KEY);
    }
  }

  return nextProfiles;
}

/**
 * Saves S3 credentials to local storage (legacy compatibility helper)
 */
export function saveCredentials(credentials: S3Credentials): void {
  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(credentials));
  }
}

/**
 * Retrieves S3 credentials from local storage (legacy compatibility helper)
 */
export function getCredentials(): S3Credentials | null {
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        return JSON.parse(stored) as S3Credentials;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Removes legacy S3 credentials from local storage
 */
export function clearCredentials(): void {
  if (typeof window !== "undefined") {
    localStorage.removeItem(STORAGE_KEY);
  }
}

/**
 * Checks if credentials exist in local storage
 */
export function hasCredentials(): boolean {
  if (typeof window !== "undefined") {
    return (
      localStorage.getItem(PROFILES_STORAGE_KEY) !== null ||
      localStorage.getItem(STORAGE_KEY) !== null
    );
  }
  return false;
}
