import { describe, it, expect, vi, beforeEach } from "vitest";

const sendMock = vi.fn();

vi.mock("@aws-sdk/client-s3", () => {
  class MockS3Client {
    send = sendMock;
  }
  class ListObjectsV2Command {
    constructor(public input: unknown) {}
  }
  class PutObjectCommand {
    constructor(public input: unknown) {}
  }
  class DeleteObjectCommand {
    constructor(public input: unknown) {}
  }
  class DeleteObjectsCommand {
    constructor(public input: unknown) {}
  }
  class CopyObjectCommand {
    constructor(public input: unknown) {}
  }
  class GetObjectCommand {
    constructor(public input: unknown) {}
  }
  return {
    S3Client: MockS3Client,
    ListObjectsV2Command,
    PutObjectCommand,
    DeleteObjectCommand,
    DeleteObjectsCommand,
    CopyObjectCommand,
    GetObjectCommand,
  };
});

import { GET, POST, DELETE, PUT } from "@/app/api/s3/objects/route";

const VALID_HEADERS = {
  "x-s3-endpoint": "https://nos.jkt-1.neo.id",
  "x-s3-region": "id-jkt",
  "x-s3-access-key-id": "test-access",
  "x-s3-secret-access-key": "test-secret",
};

describe("/api/s3/objects route", () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it("GET lists folders and files when recursive is not set", async () => {
    sendMock.mockResolvedValueOnce({
      CommonPrefixes: [{ Prefix: "images/" }],
      Contents: [{ Key: "readme.md", Size: 120, LastModified: new Date("2026-01-01") }],
      IsTruncated: false,
      KeyCount: 2,
    });

    const req = new Request("http://localhost/api/s3/objects?bucket=my-bucket", {
      headers: VALID_HEADERS,
    });
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.objects).toHaveLength(2);
    expect(json.objects[0]).toMatchObject({ key: "images/", isFolder: true });
    expect(json.objects[1]).toMatchObject({ key: "readme.md", isFolder: false });
  });

  it("GET supports recursive=true&search= and skips folder markers", async () => {
    sendMock.mockResolvedValueOnce({
      Contents: [
        { Key: "docs/", Size: 0 },
        { Key: "docs/guide.md", Size: 200 },
        { Key: "images/logo.webp", Size: 500 },
      ],
      IsTruncated: false,
    });

    const req = new Request(
      "http://localhost/api/s3/objects?bucket=my-bucket&recursive=true&search=guide",
      { headers: VALID_HEADERS }
    );
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.objects).toHaveLength(1);
    expect(json.objects[0].key).toBe("docs/guide.md");
  });

  it("GET rejects SSRF metadata endpoints and path traversal prefixes", async () => {
    const ssrfReq = new Request("http://localhost/api/s3/objects?bucket=my-bucket", {
      headers: {
        ...VALID_HEADERS,
        "x-s3-endpoint": "http://169.254.169.254/latest/meta-data",
      },
    });
    const ssrfRes = await GET(ssrfReq);
    expect(ssrfRes.status).toBe(400);

    const traversalReq = new Request(
      "http://localhost/api/s3/objects?bucket=my-bucket&prefix=../secrets/",
      { headers: VALID_HEADERS }
    );
    const traversalRes = await GET(traversalReq);
    expect(traversalRes.status).toBe(400);
  });

  it("POST uploads valid files with public-read ACL and rejects unsupported types", async () => {
    sendMock.mockResolvedValueOnce({});

    const validForm = new FormData();
    validForm.append("endpoint", "https://nos.jkt-1.neo.id");
    validForm.append("region", "id-jkt");
    validForm.append("accessKeyId", "test-access");
    validForm.append("secretAccessKey", "test-secret");
    validForm.append("bucket", "my-bucket");
    validForm.append("key", "notes/hello.md");
    validForm.append("file", new File(["# Hello"], "hello.md", { type: "text/markdown" }));

    const res = await POST(new Request("http://localhost/api/s3/objects", { method: "POST", body: validForm }));
    expect(res.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0].input).toMatchObject({
      Bucket: "my-bucket",
      Key: "notes/hello.md",
      ACL: "public-read",
      ContentType: "text/markdown",
    });

    const invalidForm = new FormData();
    invalidForm.append("endpoint", "https://nos.jkt-1.neo.id");
    invalidForm.append("region", "id-jkt");
    invalidForm.append("accessKeyId", "test-access");
    invalidForm.append("secretAccessKey", "test-secret");
    invalidForm.append("bucket", "my-bucket");
    invalidForm.append("key", "bad.exe");
    invalidForm.append("file", new File(["MZ"], "bad.exe", { type: "application/octet-stream" }));

    const badRes = await POST(new Request("http://localhost/api/s3/objects", { method: "POST", body: invalidForm }));
    expect(badRes.status).toBe(400);
  });

  it("DELETE recursively deletes folders and their nested objects", async () => {
    sendMock
      .mockResolvedValueOnce({
        Contents: [{ Key: "docs/" }, { Key: "docs/a.md" }],
        NextContinuationToken: undefined,
      })
      .mockResolvedValueOnce({});

    const req = new Request("http://localhost/api/s3/objects", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: "https://nos.jkt-1.neo.id",
        region: "id-jkt",
        accessKeyId: "test-access",
        secretAccessKey: "test-secret",
        bucket: "my-bucket",
        key: "docs/",
      }),
    });
    const res = await DELETE(req);
    expect(res.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(sendMock.mock.calls[1][0].input).toMatchObject({
      Bucket: "my-bucket",
      Delete: {
        Objects: [{ Key: "docs/" }, { Key: "docs/a.md" }],
        Quiet: true,
      },
    });
  });

  it("PUT moves/renames a single file", async () => {
    sendMock.mockResolvedValue({});

    const req = new Request("http://localhost/api/s3/objects", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: "https://nos.jkt-1.neo.id",
        region: "id-jkt",
        accessKeyId: "test-access",
        secretAccessKey: "test-secret",
        bucket: "my-bucket",
        oldKey: "a.txt",
        newKey: "archive/a.txt",
      }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(sendMock.mock.calls[0][0].input).toMatchObject({
      Bucket: "my-bucket",
      Key: "archive/a.txt",
      ACL: "public-read",
    });
    expect(sendMock.mock.calls[1][0].input).toMatchObject({
      Bucket: "my-bucket",
      Key: "a.txt",
    });
  });
});
