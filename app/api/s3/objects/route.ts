import {
  S3Client,
  ListObjectsV2Command,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  CopyObjectCommand,
  type ListObjectsV2CommandOutput,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NextResponse } from "next/server";
import { validateUploadFile } from "@/lib/upload-rules";
import {
  extractCredentialsFromRequest,
  validateEndpointUrl,
  validateObjectKey,
} from "@/lib/s3-security";

/**
 * Creates an S3 client instance with the provided credentials
 * @param credentials - S3 connection credentials
 * @returns Configured S3Client instance
 */
function createS3Client(credentials: {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}) {
  return new S3Client({
    endpoint: credentials.endpoint,
    region: credentials.region,
    credentials: {
      accessKeyId: credentials.accessKeyId,
      secretAccessKey: credentials.secretAccessKey,
    },
    forcePathStyle: true,
  });
}

/**
 * GET /api/s3/objects
 * Lists objects in a bucket with pagination support
 * Query params: bucket, prefix, continuationToken, maxKeys
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const { endpoint, region, accessKeyId, secretAccessKey } =
      extractCredentialsFromRequest(request);
    const bucket = searchParams.get("bucket");

    // Pagination & search parameters
    const prefix = searchParams.get("prefix") || "";
    const continuationToken = searchParams.get("continuationToken") || undefined;
    const maxKeys = Number.parseInt(searchParams.get("maxKeys") || "20", 10);
    const recursive = searchParams.get("recursive") === "true";
    const search = (searchParams.get("search") || "").trim().toLowerCase();

    // Validate required fields
    if (!endpoint || !region || !accessKeyId || !secretAccessKey || !bucket) {
      return NextResponse.json(
        { error: "Missing required parameters" },
        { status: 400 }
      );
    }

    const endpointCheck = validateEndpointUrl(endpoint);
    if (!endpointCheck.valid) {
      return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
    }

    const prefixCheck = validateObjectKey(prefix, { allowEmpty: true });
    if (!prefixCheck.valid) {
      return NextResponse.json({ error: prefixCheck.error }, { status: 400 });
    }

    const client = createS3Client({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
    });

    if (recursive) {
      const MAX_SEARCH_SCAN = 5000;
      let scanned = 0;
      let token: string | undefined = undefined;
      let truncated = false;
      const matchedObjects: {
        key: string;
        lastModified: Date | undefined;
        size: number;
        etag: string | undefined;
        storageClass: string | undefined;
        isFolder: boolean;
      }[] = [];

      do {
        const remaining = MAX_SEARCH_SCAN - scanned;
        const listRes: ListObjectsV2CommandOutput = await client.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            MaxKeys: Math.min(1000, remaining),
            ContinuationToken: token,
          })
        );

        const contents = listRes.Contents ?? [];
        scanned += contents.length;

        for (const obj of contents) {
          const key = obj.Key || "";
          if (!key || key.endsWith("/")) continue;
          if (search && !key.toLowerCase().includes(search)) continue;

          matchedObjects.push({
            key,
            lastModified: obj.LastModified,
            size: obj.Size || 0,
            etag: obj.ETag,
            storageClass: obj.StorageClass,
            isFolder: false,
          });
        }

        if (listRes.IsTruncated && listRes.NextContinuationToken) {
          if (scanned >= MAX_SEARCH_SCAN) {
            truncated = true;
            break;
          }
          token = listRes.NextContinuationToken;
        } else {
          token = undefined;
        }
      } while (token);

      return NextResponse.json({
        objects: matchedObjects,
        nextContinuationToken: undefined,
        isTruncated: truncated,
        prefix,
        keyCount: matchedObjects.length,
      });
    }

    /**
     * ListObjectsV2Command with pagination support
     * - Bucket: Target bucket name
     * - Prefix: Filter objects by key prefix (folder-like navigation)
     * - MaxKeys: Number of objects per page (default 20)
     * - ContinuationToken: Token for fetching next page
     */
    const command = new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix,
      MaxKeys: maxKeys,
      ContinuationToken: continuationToken,
      Delimiter: "/", // Use delimiter for folder-like navigation
    });

    const response = await client.send(command);

    // Transform response to include both objects and common prefixes (folders)
    const objects =
      response.Contents?.map((obj) => ({
        key: obj.Key || "",
        lastModified: obj.LastModified,
        size: obj.Size || 0,
        etag: obj.ETag,
        storageClass: obj.StorageClass,
        isFolder: false,
      })) || [];

    // Include common prefixes (virtual folders)
    const folders =
      response.CommonPrefixes?.map((prefix) => ({
        key: prefix.Prefix || "",
        lastModified: null,
        size: 0,
        isFolder: true,
      })) || [];

    return NextResponse.json({
      objects: [...folders, ...objects],
      nextContinuationToken: response.NextContinuationToken,
      isTruncated: response.IsTruncated || false,
      prefix: prefix,
      keyCount: response.KeyCount || 0,
    });
  } catch (error) {
    console.error("Error listing objects:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to list objects",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/s3/objects
 * Uploads a new object to the bucket
 * Expects multipart form data with file and metadata
 */
export async function POST(request: Request) {
  try {
    const formData = await request.formData();

    // Extract credentials from form data
    const endpoint = formData.get("endpoint") as string;
    const region = formData.get("region") as string;
    const accessKeyId = formData.get("accessKeyId") as string;
    const secretAccessKey = formData.get("secretAccessKey") as string;
    const bucket = formData.get("bucket") as string;
    const key = formData.get("key") as string;
    const file = formData.get("file") as File;

    // Validate required fields
    if (!endpoint || !region || !accessKeyId || !secretAccessKey || !bucket) {
      return NextResponse.json(
        { error: "Missing required credentials" },
        { status: 400 }
      );
    }

    if (!file || !key) {
      return NextResponse.json(
        { error: "File and key are required" },
        { status: 400 }
      );
    }

    const endpointCheck = validateEndpointUrl(endpoint);
    if (!endpointCheck.valid) {
      return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
    }

    const keyCheck = validateObjectKey(key);
    if (!keyCheck.valid) {
      return NextResponse.json({ error: keyCheck.error }, { status: 400 });
    }

    const validation = validateUploadFile({
      name: file.name || key,
      type: file.type,
      size: file.size,
    });

    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400 }
      );
    }

    const client = createS3Client({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
    });

    // Convert File to Buffer for upload
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    /**
     * PutObjectCommand uploads file to S3
     * - Bucket: Target bucket
     * - Key: Object key (path/filename)
     * - Body: File content as Buffer
     * - ContentType: MIME type for proper handling
     */
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: validation.mimeType,
      ACL: 'public-read' // 👈 THIS MAKES IT PUBLIC
    });

    await client.send(command);

    return NextResponse.json({
      success: true,
      message: `File "${key}" uploaded successfully`,
      key: key,
    });
  } catch (error) {
    console.error("Error uploading object:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to upload object",
      },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/s3/objects
 * Deletes an object or folder (recursively) from the bucket
 */
export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const { endpoint, region, accessKeyId, secretAccessKey, bucket, key } =
      body;

    // Validate required fields
    if (
      !endpoint ||
      !region ||
      !accessKeyId ||
      !secretAccessKey ||
      !bucket ||
      !key
    ) {
      return NextResponse.json(
        { error: "Missing required parameters" },
        { status: 400 }
      );
    }

    const endpointCheck = validateEndpointUrl(endpoint);
    if (!endpointCheck.valid) {
      return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
    }

    const keyCheck = validateObjectKey(key);
    if (!keyCheck.valid) {
      return NextResponse.json({ error: keyCheck.error }, { status: 400 });
    }

    const client = createS3Client({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
    });

    const isFolder = key.endsWith("/");

    if (isFolder) {
      // Recursively list all objects with prefix `key`
      let continuationToken: string | undefined = undefined;
      const keysToDelete: { Key: string }[] = [];

      do {
        const listRes: ListObjectsV2CommandOutput = await client.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: key,
            ContinuationToken: continuationToken,
          })
        );

        if (listRes.Contents) {
          for (const item of listRes.Contents) {
            if (item.Key) {
              keysToDelete.push({ Key: item.Key });
            }
          }
        }
        continuationToken = listRes.NextContinuationToken;
      } while (continuationToken);

      // Ensure the folder marker key itself is included
      if (!keysToDelete.some((k) => k.Key === key)) {
        keysToDelete.push({ Key: key });
      }

      // Delete in batches of 1000 (S3 limits)
      for (let i = 0; i < keysToDelete.length; i += 1000) {
        const batch = keysToDelete.slice(i, i + 1000);
        await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: batch, Quiet: true },
          })
        );
      }
    } else {
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );
    }

    return NextResponse.json({
      success: true,
      message: `"${key}" deleted successfully`,
    });
  } catch (error) {
    console.error("Error deleting object:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to delete object",
      },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/s3/objects
 * Renames or moves an object or folder (recursively) by copying to a new key then deleting the original.
 */
export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const { endpoint, region, accessKeyId, secretAccessKey, bucket, oldKey, newKey } = body;

    if (!endpoint || !region || !accessKeyId || !secretAccessKey || !bucket || !oldKey || !newKey) {
      return NextResponse.json(
        { error: "Missing required parameters: endpoint, region, accessKeyId, secretAccessKey, bucket, oldKey, newKey" },
        { status: 400 }
      );
    }

    const endpointCheck = validateEndpointUrl(endpoint);
    if (!endpointCheck.valid) {
      return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
    }

    const oldKeyCheck = validateObjectKey(oldKey);
    if (!oldKeyCheck.valid) {
      return NextResponse.json({ error: oldKeyCheck.error }, { status: 400 });
    }

    const newKeyCheck = validateObjectKey(newKey);
    if (!newKeyCheck.valid) {
      return NextResponse.json({ error: newKeyCheck.error }, { status: 400 });
    }

    const client = createS3Client({ endpoint, region, accessKeyId, secretAccessKey });

    const isFolder = oldKey.endsWith("/");

    if (isFolder) {
      const normalizedNewKey = newKey.endsWith("/") ? newKey : `${newKey}/`;

      // Recursively list all objects under oldKey prefix
      let continuationToken: string | undefined = undefined;
      const keysToMove: string[] = [];

      do {
        const listRes: ListObjectsV2CommandOutput = await client.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: oldKey,
            ContinuationToken: continuationToken,
          })
        );

        if (listRes.Contents) {
          for (const item of listRes.Contents) {
            if (item.Key) {
              keysToMove.push(item.Key);
            }
          }
        }
        continuationToken = listRes.NextContinuationToken;
      } while (continuationToken);

      if (!keysToMove.includes(oldKey)) {
        keysToMove.push(oldKey);
      }

      for (const itemKey of keysToMove) {
        const relativePath = itemKey.startsWith(oldKey)
          ? itemKey.slice(oldKey.length)
          : "";
        const targetKey = itemKey === oldKey ? normalizedNewKey : `${normalizedNewKey}${relativePath}`;

        await client.send(
          new CopyObjectCommand({
            Bucket: bucket,
            CopySource: encodeURI(`${bucket}/${itemKey}`),
            Key: targetKey,
            ACL: "public-read",
          })
        );

        await client.send(
          new DeleteObjectCommand({
            Bucket: bucket,
            Key: itemKey,
          })
        );
      }
    } else {
      // Single file copy + delete
      await client.send(
        new CopyObjectCommand({
          Bucket: bucket,
          CopySource: encodeURI(`${bucket}/${oldKey}`),
          Key: newKey,
          ACL: "public-read",
        })
      );

      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: oldKey,
        })
      );
    }

    return NextResponse.json({
      success: true,
      message: `Moved "${oldKey}" to "${newKey}"`,
      newKey,
    });
  } catch (error) {
    console.error("Error renaming/moving object:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to move object" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/s3/objects
 * Gets a pre-signed URL for downloading an object
 * Pre-signed URLs allow temporary access without exposing credentials
 */
export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { endpoint, region, accessKeyId, secretAccessKey, bucket, key } =
      body;

    // Validate required fields
    if (
      !endpoint ||
      !region ||
      !accessKeyId ||
      !secretAccessKey ||
      !bucket ||
      !key
    ) {
      return NextResponse.json(
        { error: "Missing required parameters" },
        { status: 400 }
      );
    }

    const endpointCheck = validateEndpointUrl(endpoint);
    if (!endpointCheck.valid) {
      return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
    }

    const keyCheck = validateObjectKey(key);
    if (!keyCheck.valid) {
      return NextResponse.json({ error: keyCheck.error }, { status: 400 });
    }

    const client = createS3Client({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
    });

    /**
     * Generate pre-signed URL for secure, temporary download access
     * URL expires after 1 hour (3600 seconds)
     */
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    const signedUrl = await getSignedUrl(client, command, { expiresIn: 3600 });

    return NextResponse.json({
      url: signedUrl,
      expiresIn: 3600,
    });
  } catch (error) {
    console.error("Error generating signed URL:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate download URL",
      },
      { status: 500 }
    );
  }
}
