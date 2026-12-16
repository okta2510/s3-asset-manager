import {
  S3Client,
  ListBucketsCommand,
  CreateBucketCommand,
  DeleteBucketCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
  type ListObjectsV2CommandOutput,
} from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import {
  extractCredentialsFromRequest,
  validateBucketName,
  validateEndpointUrl,
} from "@/lib/s3-security";

/**
 * Creates an S3 client instance with the provided credentials
 * Supports S3-compatible endpoints (AWS, MinIO, DigitalOcean Spaces, etc.)
 * @param credentials - Object containing endpoint, region, accessKeyId, and secretAccessKey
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
    // Force path style for S3-compatible services (MinIO, etc.)
    forcePathStyle: true,
  });
}

/**
 * GET /api/s3/buckets
 * Lists all buckets available in the S3 account
 * Requires credentials to be passed as query parameters or headers
 */
export async function GET(request: Request) {
  try {
    const { endpoint, region, accessKeyId, secretAccessKey } =
      extractCredentialsFromRequest(request);

    // Validate that all required credentials are provided
    if (!endpoint || !region || !accessKeyId || !secretAccessKey) {
      return NextResponse.json(
        { error: "Missing required credentials" },
        { status: 400 }
      );
    }

    const endpointCheck = validateEndpointUrl(endpoint);
    if (!endpointCheck.valid) {
      return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
    }

    // Create S3 client with provided credentials
    const client = createS3Client({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
    });

    // Execute ListBuckets command to get all buckets
    const command = new ListBucketsCommand({});
    const response = await client.send(command);

    // Transform response to our Bucket interface format
    const buckets =
      response.Buckets?.map((bucket) => ({
        name: bucket.Name || "",
        creationDate: bucket.CreationDate,
      })) || [];

    return NextResponse.json({ buckets });
  } catch (error) {
    console.error("Error listing buckets:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to list buckets",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/s3/buckets
 * Creates a new bucket with the specified name
 * Request body should contain: credentials and bucketName
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { endpoint, region, accessKeyId, secretAccessKey, bucketName } = body;

    // Validate required fields
    if (!endpoint || !region || !accessKeyId || !secretAccessKey) {
      return NextResponse.json(
        { error: "Missing required credentials" },
        { status: 400 }
      );
    }

    if (!bucketName) {
      return NextResponse.json(
        { error: "Bucket name is required" },
        { status: 400 }
      );
    }

    const endpointCheck = validateEndpointUrl(endpoint);
    if (!endpointCheck.valid) {
      return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
    }

    const bucketCheck = validateBucketName(bucketName);
    if (!bucketCheck.valid) {
      return NextResponse.json({ error: bucketCheck.error }, { status: 400 });
    }

    const client = createS3Client({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
    });

    // Create the bucket using CreateBucketCommand
    const command = new CreateBucketCommand({
      Bucket: bucketName,
    });

    await client.send(command);

    return NextResponse.json({
      success: true,
      message: `Bucket "${bucketName}" created successfully`,
    });
  } catch (error) {
    console.error("Error creating bucket:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to create bucket",
      },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/s3/buckets
 * Deletes a bucket (must be empty unless force=true)
 * Request body should contain: credentials, bucketName, and optional force flag
 */
export async function DELETE(request: Request) {
  let force = false;
  try {
    const body = await request.json();
    const {
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
      bucketName,
      force: forceFlag,
    } = body;
    force = Boolean(forceFlag);

    // Validate required fields
    if (!endpoint || !region || !accessKeyId || !secretAccessKey) {
      return NextResponse.json(
        { error: "Missing required credentials" },
        { status: 400 }
      );
    }

    if (!bucketName) {
      return NextResponse.json(
        { error: "Bucket name is required" },
        { status: 400 }
      );
    }

    const endpointCheck = validateEndpointUrl(endpoint);
    if (!endpointCheck.valid) {
      return NextResponse.json({ error: endpointCheck.error }, { status: 400 });
    }

    const bucketCheck = validateBucketName(bucketName);
    if (!bucketCheck.valid) {
      return NextResponse.json({ error: bucketCheck.error }, { status: 400 });
    }

    const client = createS3Client({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
    });

    if (force) {
      let continuationToken: string | undefined = undefined;
      do {
        const listResponse: ListObjectsV2CommandOutput = await client.send(
          new ListObjectsV2Command({
            Bucket: bucketName,
            ContinuationToken: continuationToken,
          })
        );

        const objectsToDelete =
          listResponse.Contents?.map((obj) => ({ Key: obj.Key! })).filter(
            (item) => Boolean(item.Key)
          ) || [];

        if (objectsToDelete.length > 0) {
          for (let i = 0; i < objectsToDelete.length; i += 1000) {
            const batch = objectsToDelete.slice(i, i + 1000);
            await client.send(
              new DeleteObjectsCommand({
                Bucket: bucketName,
                Delete: { Objects: batch, Quiet: true },
              })
            );
          }
        }

        continuationToken = listResponse.IsTruncated
          ? listResponse.NextContinuationToken
          : undefined;
      } while (continuationToken);
    }

    // Delete the bucket
    const command = new DeleteBucketCommand({
      Bucket: bucketName,
    });

    await client.send(command);

    return NextResponse.json({
      success: true,
      message: `Bucket "${bucketName}" deleted successfully`,
    });
  } catch (error) {
    console.error("Error deleting bucket:", error);
    const errName = error instanceof Error ? error.name : "";
    const errMessage = error instanceof Error ? error.message : "";
    if (!force && (errName === "BucketNotEmpty" || /not empty/i.test(errMessage))) {
      return NextResponse.json(
        {
          error:
            'Bucket is not empty. Enable "Force delete" to remove all objects first.',
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to delete bucket",
      },
      { status: 500 }
    );
  }
}
