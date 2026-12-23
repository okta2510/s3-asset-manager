import { describe, expect, it } from "vitest";
import {
  MAX_PROFILE_IMPORT_BYTES,
  mergeProfiles,
  parseProfileExport,
  serializeProfileExport,
} from "@/lib/profile-transfer";
import type { S3Profile } from "@/lib/types";

const profile: S3Profile = {
  id: "profile-neo",
  name: "NEO CDN",
  endpoint: "https://nos.jkt-1.neo.id",
  region: "id-jkt",
  accessKeyId: "access-key",
  secretAccessKey: "secret-key",
  bucket: "media",
  publicUrlBase: "https://nos.jkt-1.neo.id",
  publicUrlIncludeBucket: true,
};

describe("profile transfer", () => {
  it("serializes a versioned export file", () => {
    const raw = serializeProfileExport(
      [profile],
      new Date("2026-12-23T00:00:00.000Z")
    );

    expect(JSON.parse(raw)).toEqual({
      version: 1,
      exportedAt: "2026-12-23T00:00:00.000Z",
      profiles: [profile],
    });
  });

  it("round trips profiles and strips unknown fields", () => {
    const raw = JSON.stringify({
      version: 1,
      exportedAt: "2026-12-23T00:00:00.000Z",
      profiles: [{ ...profile, unexpected: "ignore-me" }],
    });

    const imported = parseProfileExport(raw);
    expect(imported).toEqual([profile]);
    expect(imported[0]).not.toHaveProperty("unexpected");
  });

  it("generates an ID when a profile does not have one", () => {
    const withoutId: Record<string, unknown> = { ...profile };
    delete withoutId.id;

    const [imported] = parseProfileExport(
      JSON.stringify({ version: 1, profiles: [withoutId] })
    );

    expect(imported.id).toMatch(/^profile-/);
    expect(imported.name).toBe(profile.name);
  });

  it("merges imported profiles by ID and appends new profiles", () => {
    const existing: S3Profile[] = [
      profile,
      { ...profile, id: "profile-existing", name: "Existing" },
    ];
    const imported: S3Profile[] = [
      { ...profile, name: "NEO Updated" },
      { ...profile, id: "profile-new", name: "New CDN" },
    ];

    const merged = mergeProfiles(existing, imported);

    expect(merged).toHaveLength(3);
    expect(merged[0]).toMatchObject({ id: profile.id, name: "NEO Updated" });
    expect(merged[1]).toMatchObject({
      id: "profile-existing",
      name: "Existing",
    });
    expect(merged[2]).toMatchObject({ id: "profile-new", name: "New CDN" });
  });

  it("rejects malformed and unsupported files", () => {
    expect(() => parseProfileExport("not json")).toThrow(/not valid JSON/i);
    expect(() =>
      parseProfileExport(JSON.stringify({ version: 2, profiles: [profile] }))
    ).toThrow(/unsupported/i);
    expect(() =>
      parseProfileExport(JSON.stringify({ version: 1, profiles: {} }))
    ).toThrow(/profiles/i);
    expect(() =>
      parseProfileExport(JSON.stringify({ version: 1, profiles: [] }))
    ).toThrow(/does not contain/i);
    expect(() =>
      parseProfileExport(JSON.stringify({ version: 1, profiles: [null] }))
    ).toThrow(/Profile 1 is invalid/i);
  });

  it("rejects profiles with missing required or invalid optional fields", () => {
    const missingSecret = { ...profile };
    delete (missingSecret as Partial<S3Profile>).secretAccessKey;

    expect(() =>
      parseProfileExport(
        JSON.stringify({ version: 1, profiles: [missingSecret] })
      )
    ).toThrow(/secretAccessKey/i);

    expect(() =>
      parseProfileExport(
        JSON.stringify({
          version: 1,
          profiles: [{ ...profile, publicUrlIncludeBucket: "yes" }],
        })
      )
    ).toThrow(/publicUrlIncludeBucket/i);
  });

  it("rejects duplicate profile IDs", () => {
    expect(() =>
      parseProfileExport(
        JSON.stringify({ version: 1, profiles: [profile, profile] })
      )
    ).toThrow(/Duplicate profile ID at index 2/i);
  });

  it("rejects oversized import files", () => {
    const raw = " ".repeat(MAX_PROFILE_IMPORT_BYTES + 1);
    expect(() => parseProfileExport(raw)).toThrow(/too large/i);
  });

  it("does not expose secret values in validation errors", () => {
    const secretValue = "do-not-leak-this-secret";
    const raw = JSON.stringify({
      version: 1,
      profiles: [
        {
          ...profile,
          secretAccessKey: { value: secretValue },
        },
      ],
    });

    let message = "";
    try {
      parseProfileExport(raw);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain("secretAccessKey");
    expect(message).not.toContain(secretValue);
  });
});
