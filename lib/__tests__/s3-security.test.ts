import { describe, it, expect } from "vitest";
import {
  validateEndpointUrl,
  validateObjectKey,
  validateBucketName,
  extractCredentialsFromRequest,
} from "@/lib/s3-security";

describe("validateEndpointUrl", () => {
  it("accepts valid HTTPS public endpoints", () => {
    expect(validateEndpointUrl("https://nos.jkt-1.neo.id", true)).toEqual({ valid: true });
    expect(validateEndpointUrl("https://s3.amazonaws.com", true)).toEqual({ valid: true });
  });

  it("blocks cloud metadata and private IPs in production", () => {
    expect(validateEndpointUrl("http://169.254.169.254/latest/meta-data", true).valid).toBe(false);
    expect(validateEndpointUrl("https://169.254.169.254", true).valid).toBe(false);
    expect(validateEndpointUrl("https://metadata.google.internal", true).valid).toBe(false);
    expect(validateEndpointUrl("https://127.0.0.1:9000", true).valid).toBe(false);
    expect(validateEndpointUrl("https://10.0.0.5", true).valid).toBe(false);
    expect(validateEndpointUrl("https://192.168.1.1", true).valid).toBe(false);
    expect(validateEndpointUrl("https://172.16.0.10", true).valid).toBe(false);
    expect(validateEndpointUrl("https://localhost:9000", true).valid).toBe(false);
  });

  it("allows http://localhost in non-production for local MinIO", () => {
    expect(validateEndpointUrl("http://localhost:9000", false)).toEqual({ valid: true });
    expect(validateEndpointUrl("http://127.0.0.1:9000", false)).toEqual({ valid: true });
    expect(validateEndpointUrl("http://localhost:9000", true).valid).toBe(false);
  });

  it("rejects non-HTTP(S) protocols and invalid URLs", () => {
    expect(validateEndpointUrl("file:///etc/passwd", false).valid).toBe(false);
    expect(validateEndpointUrl("ftp://example.com", false).valid).toBe(false);
    expect(validateEndpointUrl("not-a-url", false).valid).toBe(false);
  });
});

describe("validateObjectKey", () => {
  it("accepts normal object keys and prefixes", () => {
    expect(validateObjectKey("images/photo.webp")).toEqual({ valid: true });
    expect(validateObjectKey("", { allowEmpty: true })).toEqual({ valid: true });
  });

  it("rejects path traversal and null bytes", () => {
    expect(validateObjectKey("../secret.txt").valid).toBe(false);
    expect(validateObjectKey("folder/../../etc/passwd").valid).toBe(false);
    expect(validateObjectKey("file\0.png").valid).toBe(false);
    expect(validateObjectKey("").valid).toBe(false);
  });
});

describe("validateBucketName", () => {
  it("validates S3 bucket naming rules", () => {
    expect(validateBucketName("my-assets-2026")).toEqual({ valid: true });
    expect(validateBucketName("ab").valid).toBe(false);
    expect(validateBucketName("MyBucket").valid).toBe(false);
    expect(validateBucketName("my..bucket").valid).toBe(false);
    expect(validateBucketName("192.168.1.1").valid).toBe(false);
  });
});

describe("extractCredentialsFromRequest", () => {
  it("prefers custom headers over query parameters", () => {
    const req = new Request(
      "http://localhost/api/s3/objects?endpoint=https://query.example.com&accessKeyId=qKey",
      {
        headers: {
          "x-s3-endpoint": "https://header.example.com",
          "x-s3-region": "id-jkt",
          "x-s3-access-key-id": "hKey",
          "x-s3-secret-access-key": "hSecret",
        },
      }
    );
    expect(extractCredentialsFromRequest(req)).toEqual({
      endpoint: "https://header.example.com",
      region: "id-jkt",
      accessKeyId: "hKey",
      secretAccessKey: "hSecret",
    });
  });
});
