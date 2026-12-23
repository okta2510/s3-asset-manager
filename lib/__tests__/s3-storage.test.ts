import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  buildPublicUrl,
  getProfiles,
  getActiveProfile,
  setActiveProfileId,
  saveProfile,
  importProfiles,
  deleteProfile,
  saveCredentials,
} from "@/lib/s3-storage";
import type { S3Profile } from "@/lib/types";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("buildPublicUrl", () => {
  it("builds path-style public URLs with bucket name by default", () => {
    expect(
      buildPublicUrl(
        { endpoint: "https://nos.jkt-1.neo.id", publicUrlBase: "https://nos.jkt-1.neo.id/", publicUrlIncludeBucket: true },
        "assets",
        "images/logo.webp"
      )
    ).toBe("https://nos.jkt-1.neo.id/assets/images%2Flogo.webp");
  });

  it("omits bucket name when publicUrlIncludeBucket is false (bucket-bound custom CDN)", () => {
    expect(
      buildPublicUrl(
        { endpoint: "https://r2.cloudflarestorage.com", publicUrlBase: "https://cdn.mybrand.com/", publicUrlIncludeBucket: false },
        "assets",
        "hero.webp"
      )
    ).toBe("https://cdn.mybrand.com/hero.webp");
  });

  it("falls back to endpoint or NEO default when publicUrlBase is empty", () => {
    expect(
      buildPublicUrl({ endpoint: "https://s3.ap-southeast-1.amazonaws.com" }, "bucket-a", "a.txt")
    ).toBe("https://s3.ap-southeast-1.amazonaws.com/bucket-a/a.txt");

    expect(buildPublicUrl(null, "bucket-a", "a.txt")).toBe(
      "https://nos.jkt-1.neo.id/bucket-a/a.txt"
    );
  });
});

describe("multi-CDN profile storage", () => {
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    const mockStorage = createMemoryStorage();
    Object.defineProperty(globalThis, "window", {
      value: globalThis,
      configurable: true,
    });
    Object.defineProperty(globalThis, "localStorage", {
      value: mockStorage,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "window", {
      value: originalWindow,
      configurable: true,
    });
    Object.defineProperty(globalThis, "localStorage", {
      value: originalLocalStorage,
      configurable: true,
    });
  });

  it("migrates legacy s3-credentials into the first saved profile", () => {
    saveCredentials({
      endpoint: "https://nos.jkt-1.neo.id",
      region: "id-jkt",
      accessKeyId: "legacy-key",
      secretAccessKey: "legacy-secret",
      bucket: "media",
    });

    const profiles = getProfiles();
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      id: "profile-legacy",
      name: "nos.jkt-1.neo.id",
      bucket: "media",
      publicUrlBase: "https://nos.jkt-1.neo.id",
      publicUrlIncludeBucket: true,
    });
    expect(getActiveProfile()?.id).toBe("profile-legacy");
  });

  it("supports creating, switching, updating, and deleting multiple CDN profiles", () => {
    const neo: S3Profile = {
      id: "p1",
      name: "NEO CDN",
      endpoint: "https://nos.jkt-1.neo.id",
      region: "id-jkt",
      accessKeyId: "k1",
      secretAccessKey: "s1",
      publicUrlBase: "https://nos.jkt-1.neo.id",
      publicUrlIncludeBucket: true,
    };
    const r2: S3Profile = {
      id: "p2",
      name: "Cloudflare R2",
      endpoint: "https://account.r2.cloudflarestorage.com",
      region: "auto",
      accessKeyId: "k2",
      secretAccessKey: "s2",
      publicUrlBase: "https://cdn.example.com",
      publicUrlIncludeBucket: false,
    };

    saveProfile(neo);
    saveProfile(r2);
    expect(getProfiles()).toHaveLength(2);

    setActiveProfileId("p2");
    expect(getActiveProfile()?.name).toBe("Cloudflare R2");

    saveProfile({ ...r2, bucket: "static-assets" });
    expect(getActiveProfile()?.bucket).toBe("static-assets");

    const remaining = deleteProfile("p2");
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe("p1");
    expect(getActiveProfile()).toBeNull();
  });

  it("imports profiles by upserting IDs and refreshes the active profile", () => {
    const neo: S3Profile = {
      id: "p1",
      name: "NEO CDN",
      endpoint: "https://nos.jkt-1.neo.id",
      region: "id-jkt",
      accessKeyId: "k1",
      secretAccessKey: "s1",
    };
    saveProfile(neo);
    setActiveProfileId("p1");

    const updated = importProfiles([
      { ...neo, name: "NEO Updated", bucket: "media" },
      {
        ...neo,
        id: "p2",
        name: "Cloudflare R2",
        endpoint: "https://account.r2.cloudflarestorage.com",
        region: "auto",
      },
    ]);

    expect(updated).toHaveLength(2);
    expect(updated[0]).toMatchObject({ id: "p1", name: "NEO Updated" });
    expect(getActiveProfile()).toMatchObject({
      id: "p1",
      name: "NEO Updated",
      bucket: "media",
    });
  });

  it("selects the first imported profile when no profile is active", () => {
    const neo: S3Profile = {
      id: "p1",
      name: "NEO CDN",
      endpoint: "https://nos.jkt-1.neo.id",
      region: "id-jkt",
      accessKeyId: "k1",
      secretAccessKey: "s1",
    };
    saveProfile(neo);

    importProfiles([
      {
        ...neo,
        id: "p2",
        name: "Cloudflare R2",
        endpoint: "https://account.r2.cloudflarestorage.com",
        region: "auto",
      },
    ]);

    expect(getActiveProfile()?.id).toBe("p2");
  });
});
