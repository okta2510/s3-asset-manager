import {
  S3Client,
  ListObjectsV2Command,
  type ListObjectsV2CommandOutput,
} from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import {
  extractCredentialsFromRequest,
  validateEndpointUrl,
} from "@/lib/s3-security";

const MAX_SCAN_OBJECTS = 10000;

/**
 * Creates an S3 client instance with the provided credentials.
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
 * GET /api/s3/buckets/stats
 * Computes object count and total size for a bucket (capped at 10,000 objects).
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const { endpoint, region, accessKeyId, secretAccessKey } =
      extractCredentialsFromRequest(request);
    const bucket = searchParams.get("bucket");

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

    const client = createS3Client({
      endpoint,
      region,
      accessKeyId,
      secretAccessKey,
    });

    let objectCount = 0;
    let totalSize = 0;
    let continuationToken: string | undefined = undefined;
    let truncated = false;

    do {
      const remaining = MAX_SCAN_OBJECTS - objectCount;
      const response: ListObjectsV2CommandOutput = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          MaxKeys: Math.min(1000, remaining),
          ContinuationToken: continuationToken,
        })
      );

      for (const item of response.Contents ?? []) {
        objectCount += 1;
        totalSize += item.Size || 0;
      }

      if (response.IsTruncated && response.NextContinuationToken) {
        if (objectCount >= MAX_SCAN_OBJECTS) {
          truncated = true;
          break;
        }
        continuationToken = response.NextContinuationToken;
      } else {
        continuationToken = undefined;
      }
    } while (continuationToken);

    return NextResponse.json({
      objectCount,
      totalSize,
      truncated,
    });
  } catch (error) {
    console.error("Error fetching bucket stats:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch bucket stats",
      },
      { status: 500 }
    );
  }
}
